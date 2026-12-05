"""PostgreSQL-backed demo sales; Gemini may propose, only the review UI can post."""
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Callable
import os
import secrets
import time

import psycopg
from ledger import Drafts, LEDGER, lookup, money, normalize

# Starting fixtures are imported into empty tables. Operators can add new records at runtime.
# SKU, product family, package size (grams), unit, price in paise, stock in sale-unit thousandths, aliases.
ITEMS = (
    ("RICE-LOOSE", "Rice", 0, "kg", 6000, 100000, ("chawal", "चावल")),
    ("SUGAR-LOOSE", "Sugar", 0, "kg", 4800, 100000, ("cheeni", "चीनी")),
    ("OIL-LOOSE", "Cooking oil", 0, "L", 15000, 100000, ("oil", "tel", "तेल")),
    ("NIRMA-1KG", "Nirma", 1000, "pack", 8500, 20000, ("nirma 1 kg","1 kg nirma","nirma 1kg")),
    ("NIRMA-2KG", "Nirma", 2000, "pack", 16000, 12000, ("nirma 2 kg","2 kg nirma","nirma 2kg")),
)
SCHEMA = (
    """CREATE TABLE IF NOT EXISTS merchant_customer (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL,
        fixture_key text UNIQUE, aliases text[] NOT NULL DEFAULT '{}',
        email text UNIQUE, phone text UNIQUE, opening_paise bigint NOT NULL DEFAULT 0 CHECK(opening_paise>=0))""",
    """CREATE TABLE IF NOT EXISTS merchant_item (
        sku text PRIMARY KEY, name text NOT NULL, package_grams integer NOT NULL CHECK(package_grams>=0),
        unit text NOT NULL CHECK(unit IN ('kg','L','pack')), price_paise integer NOT NULL CHECK(price_paise>0),
        stock_milli integer NOT NULL CHECK(stock_milli>=0), aliases text[] NOT NULL DEFAULT '{}',
        CHECK((unit='pack' AND package_grams>0 AND stock_milli%1000=0) OR (unit!='pack' AND package_grams=0)))""",
    """CREATE TABLE IF NOT EXISTS merchant_ledger_sale (
        id text PRIMARY KEY, customer_id bigint NOT NULL REFERENCES merchant_customer,
        sku text NOT NULL REFERENCES merchant_item, quantity_milli integer NOT NULL CHECK(quantity_milli>0),
        unit_price_paise integer NOT NULL CHECK(unit_price_paise>0),
        total_paise bigint NOT NULL CHECK(total_paise>0), balance_before_paise bigint NOT NULL CHECK(balance_before_paise>=0),
        created_at timestamptz NOT NULL DEFAULT now())""",
    """CREATE TABLE IF NOT EXISTS merchant_sale_slip (
        id text PRIMARY KEY, customer_id bigint NOT NULL REFERENCES merchant_customer,
        created_at timestamptz NOT NULL DEFAULT now())""",
    "ALTER TABLE merchant_ledger_sale ADD COLUMN IF NOT EXISTS slip_id text REFERENCES merchant_sale_slip(id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS merchant_sale_slip_sku_idx ON merchant_ledger_sale(slip_id,sku)",
    "CREATE INDEX IF NOT EXISTS merchant_ledger_sale_customer_idx ON merchant_ledger_sale(customer_id)",
)

def normalized_phone(query):
    import re
    if not re.fullmatch(r"[+0-9 ().-]+",query):
        return None
    digits=re.sub(r"[^0-9]","",query)
    if len(digits)==10:
        digits="91"+digits
    return "+"+digits if 11<=len(digits)<=15 else None

def display_item(row):
    sku,name,grams,unit,price,stock,aliases=row
    label=f"{name} {grams / 1000:g} kg pack" if grams else name
    return {"sku":sku,"name":name,"product":label,"package_grams":grams,"unit":unit,"price_paise":price,
            "price":money(price),"stock_milli":stock,"aliases":list(aliases)}

class Store:
    def __init__(self, dsn=None):
        self.dsn = dsn if dsn is not None else os.getenv("MERCHANT_DATABASE_URL")

    def connect(self):
        return psycopg.connect(self.dsn, connect_timeout=5)

    def initialize(self):
        if not self.dsn:
            return
        with self.connect() as db:
            db.execute("SELECT pg_advisory_xact_lock(11261522)")
            for statement in SCHEMA:
                db.execute(statement)
            for i,(name, aliases, _) in enumerate(LEDGER,1):
                db.execute("""INSERT INTO merchant_customer (name,fixture_key,aliases,email,opening_paise)
                    VALUES (%s,%s,%s,%s,%s) ON CONFLICT (fixture_key) DO NOTHING""",
                    (name, name, [normalize(a) for a in aliases],f"customer{i}@example.test",lookup(name)["balance_paise"]))
            for sku,name,grams,unit,price,stock,aliases in ITEMS:
                db.execute("INSERT INTO merchant_item VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(sku) DO NOTHING",
                    (sku,name,grams,unit,price,stock,[normalize(a) for a in aliases]))

    def customers(self):
        if not self.dsn:return []
        with self.connect() as db:
            rows=db.execute("SELECT id,name,email,phone FROM merchant_customer ORDER BY name,id").fetchall()
        return [dict(zip(("id","name","email","phone"),row)) for row in rows]

    def add_customer(self, name, email, phone):
        with self.connect() as db:
            row=db.execute("INSERT INTO merchant_customer(name,email,phone) VALUES (%s,%s,%s) RETURNING id,name,email,phone",
                           (name,email,phone)).fetchone()
        return dict(zip(("id","name","email","phone"),row))

    def items(self):
        if not self.dsn:
            return [display_item(row) for row in ITEMS]
        with self.connect() as db:
            rows=db.execute("SELECT sku,name,package_grams,unit,price_paise,stock_milli,aliases FROM merchant_item ORDER BY name,package_grams,sku").fetchall()
        return [display_item(row) for row in rows]

    def add_item(self, sku,name,grams,unit,price,stock,aliases):
        with self.connect() as db:
            row=db.execute("INSERT INTO merchant_item VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING *",
                           (sku,name,grams,unit,price,stock,aliases)).fetchone()
        return display_item(row)

    def find_item(self, query):
        q=normalize(query)
        if not q:return {"status":"missing"}
        exact, family=[],[]
        for item in self.items():
            labels=[item["sku"],item["product"],*item["aliases"]]
            if item["unit"]!="pack":labels.append(item["name"])
            if any(q==normalize(label) for label in labels):
                exact.append(item)
            elif q==normalize(item["name"]):
                family.append(item)
        found=exact or family
        if not found:return {"status":"item_not_found"}
        if len(found)!=1:return {"status":"ambiguous_item","choices":[x["product"] for x in found]}
        return {"status":"item_verified",**found[0]}

    @staticmethod
    def extra(db, customer_id):
        return int(db.execute("SELECT COALESCE(sum(total_paise),0) FROM merchant_ledger_sale WHERE customer_id=%s",
                              (customer_id,)).fetchone()[0])

    def resolve(self, query):
        if not self.dsn:return lookup(query)
        q=normalize(query)
        if len(q)<2:return {"status":"missing"}
        contact=(query.strip().casefold() if "@" in query else normalized_phone(query))
        with self.connect() as db:
            rows=db.execute("SELECT id,name,aliases,email,phone,opening_paise FROM merchant_customer ORDER BY name,id").fetchall()
            exact,partial=[],[]
            for row in rows:
                labels=(normalize(row[1]),*row[2])
                if contact:
                    if contact in (row[3],row[4]):exact.append(row)
                elif q in labels:exact.append(row)
                elif any(q in x.split() or x.startswith(q+" ") for x in labels):partial.append(row)
            matches=exact or partial
            if not matches:return {"status":"not_found"}
            if len(matches)>1:return {"status":"ambiguous","choices":[r[1] for r in matches]}
            cid,name,*_,opening=matches[0]
            return {"status":"verified","customer":name,"customer_id":cid,"balance_paise":opening+self.extra(db,cid)}

    def resolve_id(self, cid):
        with self.connect() as db:
            row=db.execute("SELECT name,opening_paise FROM merchant_customer WHERE id=%s",(cid,)).fetchone()
            if not row:return {"status":"not_found"}
            return {"status":"verified","customer":row[0],"customer_id":cid,"balance_paise":row[1]+self.extra(db,cid)}

    def post(self, draft):
        if not self.dsn:return {"status":"database_required","message":"PostgreSQL is not configured; no sale was saved."}
        cid, draft_id = draft["customer_id"], draft["draft_id"]
        changed = {"status":"changed","message":"The balance, price or stock changed. Prepare and review a fresh slip."}
        with self.connect() as db:
            opening=db.execute("SELECT opening_paise FROM merchant_customer WHERE id=%s FOR UPDATE",(cid,)).fetchone()
            if not opening:
                return changed
            if db.execute("SELECT 1 FROM merchant_sale_slip WHERE id=%s",(draft_id,)).fetchone():
                return {"status":"stale","message":"This slip has already been posted."}
            before=opening[0]+self.extra(db,cid)
            if before!=draft["balance_paise"]:
                return changed
            lines=draft["lines"]
            # Consistent lock order even when merchants say the items in opposite orders.
            rows=db.execute("""SELECT sku,price_paise,stock_milli,unit FROM merchant_item
                WHERE sku=ANY(%s) ORDER BY sku FOR UPDATE""",([line["sku"] for line in lines],)).fetchall()
            by_sku={row[0]:row[1:] for row in rows}
            amounts=[]
            for line in lines:
                item=by_sku.get(line["sku"])
                qty=line["quantity_milli"]
                if not item or item[0]!=line["price_paise"] or item[1]<qty or item[2]!=line["unit"]:
                    return changed
                amounts.append((item[0]*qty+500)//1000)
            db.execute("INSERT INTO merchant_sale_slip(id,customer_id) VALUES (%s,%s)",(draft_id,cid))
            running=before
            for idx,(line,amount) in enumerate(zip(lines,amounts)):
                db.execute("""INSERT INTO merchant_ledger_sale
                    (id,customer_id,sku,quantity_milli,unit_price_paise,total_paise,balance_before_paise,slip_id)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
                    (f"{draft_id}:{idx}",cid,line["sku"],line["quantity_milli"],line["price_paise"],amount,running,draft_id))
                db.execute("UPDATE merchant_item SET stock_milli=stock_milli-%s WHERE sku=%s",(line["quantity_milli"],line["sku"]))
                running+=amount
        return {"status":"posted","customer":draft["customer"],"amount":money(running-before),"balance":money(running),
                "line_count":len(lines),"receipt":"Slip "+draft_id[:8].upper(),"message":"Udhaari slip and stock saved together."}

def quantity_milli(value):
    try:
        n = Decimal(str(value))
        if not n.is_finite() or not Decimal("0.1") <= n <= 100 or (n*10) % 1:
            return None
        return int(n*1000)
    except (InvalidOperation, ValueError, TypeError, OverflowError):
        return None

@dataclass
class Conversation:
    store: Store
    clock: Callable = time.monotonic
    sale: dict|None = field(default=None, init=False)
    previous_sale: dict|None = field(default=None, init=False)
    reminders: Drafts = field(init=False)

    def __post_init__(self):
        self.reminders = Drafts(clock=self.clock, resolver=self.store.resolve, recheck=self.store.resolve_id)

    def start_turn(self):
        if self.sale and self.sale["expires"] <= self.clock():
            self.sale = None
        if self.previous_sale and self.previous_sale["expires"] <= self.clock():
            self.previous_sale = None
        self.reminders.invalidate()

    def dismiss(self):
        self.sale = self.previous_sale = None
        self.reminders.invalidate()

    def _hold(self):
        # Failed edits must revoke the old approval, without losing the editable lines.
        if self.sale:
            self.previous_sale = self.sale
        self.sale = None
        self.reminders.invalidate()
        return self.previous_sale

    def _publish(self, record, pending, changes):
        if not pending:
            self.dismiss()
            return {"status":"cancelled","message":"Slip is empty. Nothing was saved."}
        if len(pending)>10:
            return {"status":"invalid_sale","message":"Use at most ten distinct items per slip."}
        lines=[]
        for qty,item in pending.values():
            if qty>item["stock_milli"]:
                return {"status":"insufficient_stock","message":f'Not enough stock for {item["product"]}.'}
            price=item["price_paise"]
            amount=(price*qty+500)//1000
            if amount<1:
                return {"status":"invalid_sale","message":"Amount is below one paisa."}
            lines.append({"sku":item["sku"],"product":item["product"],"unit":item["unit"],"price_paise":price,
                          "quantity_milli":qty,"quantity":f"{qty/1000:g}","unit_price":money(price),
                          "amount_paise":amount,"amount":money(amount)})
        total=sum(line["amount_paise"] for line in lines)
        before=record["balance_paise"]
        data={**record,"status":"draft","kind":"sale","lines":lines,"changes":changes,
              "previous_balance":money(before),"amount":money(total),"new_balance":money(before+total),
              "draft_id":secrets.token_urlsafe(16)}
        self.previous_sale=None
        self.sale={**data,"expires":self.clock()+120}
        return data

    def _quote_item(self, entry, *, require_unit=True):
        product=entry.get("product")
        if not isinstance(product,str) or not product or len(product)>120:
            return None,{"status":"missing","message":"Specify the product and, for packs, the size."}
        item=self.store.find_item(product)
        if item["status"]!="item_verified":
            return None,item
        unit=entry.get("unit")
        if (require_unit or unit is not None) and unit!=item["unit"]:
            return None,{"status":"unit_mismatch","expected_unit":item["unit"],"product":item["product"],
                         "message":f'{item["product"]} is sold in {item["unit"]}. Confirm the quantity in that unit.'}
        return item,None

    def new_slip(self, customer, entries, *, customer_id=None, require_unit=True):
        self._hold()
        if not self.store.dsn:
            return {"status":"database_required","message":"Connect PostgreSQL to record a demo sale."}
        if not isinstance(customer,str) or len(customer)>100 or not isinstance(entries,list) or not 1<=len(entries)<=10:
            return {"status":"invalid_sale","message":"Supply a customer and one to ten items."}
        record=self.store.resolve_id(customer_id) if customer_id is not None else self.store.resolve(customer)
        if record["status"]!="verified":
            return record
        pending={}
        for entry in entries:
            if not isinstance(entry,dict):
                return {"status":"invalid_sale"}
            item,error=self._quote_item(entry,require_unit=require_unit)
            if error:
                return error
            sku=item["sku"]
            if sku in pending:
                return {"status":"duplicate_item","message":"Use one final quantity per SKU, including any corrections."}
            qty=quantity_milli(entry.get("quantity"))
            if qty is None or (item["unit"]=="pack" and qty%1000):
                return {"status":"invalid_sale","message":"Use whole packs, or tenths for loose items."}
            pending[sku]=(qty,item)
        return self._publish(record,pending,[])

    def edit_slip(self, changes, *, require_unit=True):
        old=self._hold()
        if not old or old["expires"]<=self.clock():
            self.dismiss()
            return {"status":"no_pending_sale","message":"Start a new Udhaari slip first."}
        if not isinstance(changes,list) or not 1<=len(changes)<=10:
            return {"status":"invalid_sale","message":"Specify the items and quantities to change."}
        record=self.store.resolve_id(old["customer_id"])
        if record["status"]!="verified":
            return record
        pending={}
        for line in old["lines"]:
            item=self.store.find_item(line["sku"])
            if item["status"]!="item_verified":
                return item
            pending[line["sku"]]=(line["quantity_milli"],item)
        applied=[]
        seen=set()
        for change in changes:
            if not isinstance(change,dict):
                return {"status":"invalid_sale"}
            op=change.get("operation")
            if op not in ("set","add","remove"):
                return {"status":"invalid_sale"}
            item,error=self._quote_item(change,require_unit=require_unit and op!="remove")
            if error:
                return error
            sku=item["sku"]
            if sku in seen:
                return {"status":"duplicate_item","message":"Use one change per item."}
            seen.add(sku)
            prior=pending.get(sku)
            if op in ("set","remove") and not prior:
                return {"status":"item_not_on_slip","message":"That item is not on the slip."}
            if op=="remove":
                del pending[sku]
                applied.append({"kind":"removed","product":item["product"]})
                continue
            qty=quantity_milli(change.get("quantity"))
            if qty is None or (item["unit"]=="pack" and qty%1000):
                return {"status":"invalid_sale","message":"Use whole packs, or tenths for loose items."}
            if op=="add" and prior:
                qty+=prior[0]
            if qty>100000:
                return {"status":"invalid_sale","message":"Maximum quantity per line is 100."}
            pending[sku]=(qty,item)
            applied.append({"kind":"updated" if prior else "added","product":item["product"],
                            "quantity":f"{qty/1000:g}","unit":item["unit"]})
        return self._publish(record,pending,applied)

    def new_sale(self, customer, product, quantity, *, customer_id=None):
        result=self.new_slip(customer,[{"product":product,"quantity":quantity}],customer_id=customer_id,require_unit=False)
        return {**result, **{k:v for k,v in result["lines"][0].items() if k!="amount"}} if result["status"]=="draft" else result

    def revise_sale(self, quantity):
        old=self.sale or self.previous_sale
        if not old or len(old["lines"])!=1:
            self._hold()
            return {"status":"no_pending_sale","message":"Name the item you want to correct."}
        result=self.edit_slip([{"product":old["lines"][0]["sku"],"operation":"set","quantity":quantity}],require_unit=False)
        return {**result, **{k:v for k,v in result["lines"][0].items() if k!="amount"}} if result["status"]=="draft" else result

    def prepare(self, query, language):
        if self.sale or self.previous_sale:
            return {"status":"pending_slip","message":"Approve or discard the open slip before preparing a reminder."}
        result = self.reminders.prepare(query, language)
        return {**result, "kind":"reminder"} if result["status"] == "draft" else result

    def approve(self, draft_id):
        if self.sale:
            sale=self.sale
            if not isinstance(draft_id, str) or not secrets.compare_digest(sale["draft_id"],draft_id):
                return {"status":"stale","message":"This draft is no longer current."}
            self.dismiss()
            if sale["expires"] <= self.clock():
                return {"status":"expired","message":"Prepare a fresh draft."}
            return self.store.post(sale)
        return self.reminders.approve(draft_id)

def execute_tool(conversation, name, args):
    if name == "find_item":
        item = args.get("item")
        return conversation.store.find_item(item) if isinstance(item,str) and len(item)<=120 else {"status":"missing"}
    if name == "cancel_draft":
        conversation.dismiss()
        return {"status":"cancelled","message":"Draft discarded. Nothing was saved."}
    if name == "hold_udhaari_slip":
        conversation._hold()
        return {"status":"clarification_required","message":"Clarify which item or quantity should change."}
    if name == "prepare_udhaari_slip":
        return conversation.new_slip(args.get("customer"),args.get("entries"))
    if name == "edit_udhaari_slip":
        return conversation.edit_slip(args.get("changes"))
    if name == "prepare_credit_sale":
        return conversation.new_sale(args.get("customer"),args.get("product"),args.get("quantity"))
    if name == "revise_credit_sale":
        return conversation.revise_sale(args.get("quantity"))
    customer = args.get("customer")
    if not isinstance(customer,str) or len(customer)>100:
        return {"status":"missing"}
    if name == "lookup_balance":
        return conversation.store.resolve(customer)
    if name == "prepare_reminder":
        return conversation.prepare(customer,args.get("language","hi"))
    return {"status":"unsupported"}
