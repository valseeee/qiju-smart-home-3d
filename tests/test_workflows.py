import copy
import tempfile
import time
import unittest
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from pathlib import Path

from backend.control import Problem
from backend.service import Home
from backend.storage import Store


class Workflows(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store=Store(Path(temp.name)/'test.sqlite3')
        self.home=Home(self.store)

    def item(self,ident):
        return next(i for i in self.home.snapshot()['items'] if i['id']==ident)

    def completed(self,run_id):
        stop=time.monotonic()+3
        while time.monotonic()<stop:
            with self.store.transaction() as db:
                run=self.store.get(db,'scene_run',run_id)
            if run['status']!='running':
                return run
            time.sleep(.02)
        self.fail('Scenario did not reach a terminal state')

    def test_backup_is_validated_and_can_be_reversed(self):
        backup=self.home.backup.export()
        broken=copy.deepcopy(backup)
        broken['items'][0]['roomId']='missing'
        with self.assertRaises(Problem):
            self.home.backup.preview(broken)
        self.assertEqual(self.item('sofa')['x'],backup['items'][0]['x'])
        preview=self.home.backup.preview(backup)
        self.home.save_item({'x':3.75},'sofa')
        with self.assertRaises(Problem) as exc:
            self.home.backup.restore({'backup':backup,'previewToken':preview['previewToken']})
        self.assertEqual(exc.exception.status,409)
        preview=self.home.backup.preview(backup)
        self.home.backup.restore({'backup':backup,'previewToken':preview['previewToken']})
        self.assertEqual(self.item('sofa')['x'],backup['items'][0]['x'])
        checkpoint=self.home.backup.preview(undo=True)
        self.home.backup.restore({'previewToken':checkpoint['previewToken']},undo=True)
        self.assertEqual(self.item('sofa')['x'],3.75)

    def test_scene_respects_manual_changes_and_cancel_stops_delayed_action(self):
        scene=self.home.scene_config('test-scene',{'name':'延时测试','description':'保护手动操作','condition':'any',
            'steps':[{'type':'lamp','room':'客厅','key':'brightness','value':15,'delay':.4}]})
        run=self.home.start_scene(scene['id'])
        self.home.command('light',{'key':'brightness','value':55,'requestId':'manual'})
        result=self.completed(run['id'])
        self.assertEqual(result['status'],'partial')
        self.assertTrue(result['steps'][0]['protected'])
        self.assertEqual(self.item('light')['state']['brightness'],55)
        run=self.home.start_scene(scene['id'])
        self.home.cancel_scene(run['id'])
        self.assertEqual(self.completed(run['id'])['status'],'cancelled')
        time.sleep(.45)
        self.assertEqual(self.item('light')['state']['brightness'],55)

    def test_followup_uses_current_state_and_exact_retries_are_idempotent(self):
        self.home.assistant.save_profile({'roomId':'living','brightness':42,'temperature':25})
        specific=self.home.language({'query':'把客厅灯亮度调到我的偏好'})
        self.assertEqual(specific['value'],42)
        self.assertEqual(self.home.language({'query':'打开空调'})['itemId'],'cooler')
        preview=self.home.language({'query':'再暗一点','contextId':'light'})
        payload={**preview,'requestId':'turn'}
        first=self.home.language(payload,True)
        self.assertEqual(first['status'],'success')
        self.assertEqual(self.home.language(payload,True),first)
        stale=self.home.language({'query':'再暗一点','contextId':'light'})
        self.home.command('light',{'key':'brightness','value':38,'requestId':'adjusted'})
        with self.assertRaises(Problem) as exc:
            self.home.language({**stale,'requestId':'followup'},True)
        self.assertEqual(exc.exception.status,409)

    def test_room_rename_keeps_scene_targets_and_rejects_orphaned_items(self):
        self.home.room({'name':'起居室'},'living')
        plan=self.home.scene_preview('home')
        self.assertTrue(any(step['itemId']=='light' for step in plan['steps']))
        self.assertIn('起居室',[step['room'] for step in plan['scene']['steps']])
        with self.assertRaises(Problem):
            self.home.room({'width':2},'living')
        with self.assertRaises(Problem):
            self.home.remove('room','living')
        self.assertEqual(self.home.snapshot()['rooms'][0]['width'],7.2)

    def test_habit_evidence_counts_distinct_days(self):
        now=datetime(2026,11,29,18,30,tzinfo=timezone.utc)
        class Clock(datetime):
            @classmethod
            def now(cls,tz=None):
                return now.astimezone(tz)
        with self.store.transaction(write=True) as db:
            for idx,delta in enumerate([1,1,2,3,31]):
                self.store.put(db,'scene_run',{'id':str(idx),'sceneId':'home','status':'success',
                    'startedAt':(now-timedelta(days=delta)).timestamp()})
        with patch('backend.assistant.datetime',Clock):
            evidence=self.home.assistant.suggestions({'offsetMinutes':0})
            self.assertEqual(evidence['suggestions'][0]['count'],3)
            self.home.assistant.save_profile({'suggestions':False})
            self.assertFalse(self.home.assistant.suggestions({})['enabled'])
            demo=self.home.assistant.suggestions({'sample':True})
            self.assertTrue(demo['sample'])
            self.assertEqual(demo['suggestions'][0]['count'],4)


if __name__=='__main__':
    unittest.main()
