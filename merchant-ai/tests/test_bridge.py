import asyncio
import os
from types import SimpleNamespace
from unittest import TestCase, skipUnless
from unittest.mock import patch

from fastapi.testclient import TestClient
import app as module


class FakeVoice:
    def __init__(self):
        self.events = asyncio.Queue()
        self.inputs = []
        self.tool_results = []
        self.call = SimpleNamespace(name="prepare_reminder", args={"customer":"Ritesh Patil"}, id="test-call")

    async def __aenter__(self): return self
    async def __aexit__(self, *args): pass
    def connect(self, **kwargs): return self

    async def send_realtime_input(self, **kwargs):
        self.inputs.append(kwargs)
        if "activity_end" in kwargs:
            await self.events.put(SimpleNamespace(
                tool_call=SimpleNamespace(function_calls=self.call if isinstance(self.call,list) else [self.call]), server_content=None, usage_metadata=None))

    async def send_tool_response(self, function_responses):
        self.tool_results.extend(function_responses)
        audio=SimpleNamespace(inline_data=SimpleNamespace(data=b"\x01\x00",mime_type="audio/pcm"))
        await self.events.put(SimpleNamespace(
            tool_call=None, usage_metadata=None, server_content=SimpleNamespace(
                input_transcription=None, output_transcription=SimpleNamespace(text=getattr(self,"readback","")), interrupted=False,
                model_turn=SimpleNamespace(parts=[audio]), turn_complete=True)))

    async def receive(self):
        while True:
            msg=await self.events.get()
            yield msg
            if msg.server_content and msg.server_content.turn_complete:
                return


class Bridge(TestCase):
    def test_unconfigured_mode_is_explicit(self):
        with patch.object(module,"PROJECT",None):
            with TestClient(module.app).websocket_connect("/voice",headers={"Origin":"http://testserver"}) as ws:
                self.assertEqual(ws.receive_json()["type"],"error")

    def test_websocket_voice_round_trip_and_safe_approval(self):
        voice=FakeVoice()
        voice.live=voice
        with patch.object(module,"PROJECT","fake-project"), patch.object(module.genai,"Client",return_value=SimpleNamespace(aio=voice)):
            with TestClient(module.app).websocket_connect("/voice",headers={"Origin":"http://testserver"}) as ws:
                self.assertEqual(ws.receive_json()["type"],"ready")
                ws.send_json({"type":"start"})
                self.assertEqual(ws.receive_json()["type"],"clear")
                ws.send_bytes(b"\x00\x00"*320)
                ws.send_json({"type":"stop"})
                draft=ws.receive_json()
                self.assertEqual((draft["type"],draft["amount"]),("draft","₹1,500"))
                self.assertEqual(ws.receive_json()["type"],"latency")
                self.assertEqual(ws.receive_bytes(),b"\x01\x00")
                self.assertEqual(ws.receive_json()["type"],"done")
                ws.send_json({"type":"approve","draft_id":draft["draft_id"]})
                self.assertEqual(ws.receive_json()["status"],"simulated")
                ws.send_json({"type":"approve","draft_id":draft["draft_id"]})
                self.assertEqual(ws.receive_json()["status"],"stale")
        self.assertEqual(len(voice.inputs[1]["audio"].data),640)
        self.assertNotIn("draft_id",voice.tool_results[0].response)


    @skipUnless(os.getenv("MERCHANT_TEST_DATABASE_URL"),"use the isolated PostgreSQL test runner")
    def test_two_voice_turns_then_one_real_click(self):
        voice=FakeVoice()
        voice.live=voice
        store=module.Store(os.environ["MERCHANT_TEST_DATABASE_URL"])
        store.initialize()
        name="Fixture readback"
        person=store.add_customer(name,"fixture-readback@example.test",None)
        before={sku:store.find_item(sku)["stock_milli"] for sku in ("SUGAR-LOOSE","OIL-LOOSE")}
        try:
            voice.call=SimpleNamespace(name="prepare_udhaari_slip",id="first",args={"customer":name,"entries":[
                {"product":"sugar","quantity":2,"unit":"kg"},{"product":"oil","quantity":2,"unit":"L"}]})
            voice.readback="Do kilo cheeni, do litre tel. Abhi save nahi kiya."
            with patch.object(module,"STORE",store), patch.object(module,"PROJECT","fake-project"), patch.object(
                    module.genai,"Client",return_value=SimpleNamespace(aio=voice)):
                with TestClient(module.app).websocket_connect("/voice",headers={"Origin":"http://testserver"}) as ws:
                    self.assertEqual(ws.receive_json()["type"],"ready")
                    ws.send_json({"type":"start"})
                    self.assertEqual(ws.receive_json()["type"],"clear")
                    ws.send_json({"type":"stop"})
                    draft=ws.receive_json()
                    self.assertEqual((draft["type"],len(draft["lines"]),draft["amount"]),("draft",2,"₹396"))
                    self.assertEqual(ws.receive_json()["text"],voice.readback)
                    self.assertEqual(ws.receive_json()["type"],"latency")
                    self.assertEqual(ws.receive_bytes(),b"\x01\x00")
                    self.assertEqual(ws.receive_json()["type"],"done")
                    self.assertEqual(store.resolve_id(person["id"])["balance_paise"],0)
                    # A single utterance cannot execute a second competing mutation.
                    voice.call=[
                        SimpleNamespace(name="edit_udhaari_slip",id="edit",args={"changes":[
                            {"product":"sugar","quantity":3,"unit":"kg","operation":"set"}]}),
                        SimpleNamespace(name="cancel_draft",id="competing",args={})]
                    voice.readback="Cheeni teen kilo kar di."
                    ws.send_json({"type":"start"})
                    ws.send_json({"type":"stop"})
                    revised=ws.receive_json()
                    self.assertEqual((revised["type"],revised["amount"]),("draft","₹444"))
                    self.assertEqual(ws.receive_json()["status"],"one_edit_per_turn")
                    self.assertEqual(ws.receive_json()["text"],voice.readback)
                    self.assertEqual(ws.receive_json()["type"],"latency")
                    self.assertEqual(ws.receive_bytes(),b"\x01\x00")
                    self.assertEqual(ws.receive_json()["type"],"done")
                    ws.send_json({"type":"approve","draft_id":draft["draft_id"]})
                    self.assertEqual(ws.receive_json()["status"],"stale")
                    self.assertEqual(store.resolve_id(person["id"])["balance_paise"],0)
                    ws.send_json({"type":"approve","draft_id":revised["draft_id"]})
                    self.assertEqual(ws.receive_json()["status"],"posted")
                    self.assertEqual(store.resolve_id(person["id"])["balance_paise"],44400)
                    self.assertTrue(all("draft_id" not in t.response for t in voice.tool_results))
        finally:
            with store.connect() as db:
                db.execute("DELETE FROM merchant_ledger_sale WHERE customer_id=%s",(person["id"],))
                db.execute("DELETE FROM merchant_sale_slip WHERE customer_id=%s",(person["id"],))
                db.execute("DELETE FROM merchant_customer WHERE id=%s",(person["id"],))
                for sku,quantity in before.items():
                    db.execute("UPDATE merchant_item SET stock_milli=%s WHERE sku=%s",(quantity,sku))
