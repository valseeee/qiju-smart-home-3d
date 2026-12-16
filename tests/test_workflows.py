import copy
import json
import sqlite3
import tempfile
from pathlib import Path
from uuid import uuid4
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
import time
import unittest
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from backend.settings import database_url

from backend.control import Problem
from backend.service import Home
from backend.migrate_sqlite import migrate
from backend.storage import Store


class Workflows(unittest.TestCase):
    def fresh_store(self):
        dsn = database_url()
        schema = 'test_' + uuid4().hex
        with psycopg.connect(dsn) as db:
            db.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
        def cleanup():
            with psycopg.connect(dsn) as db:
                db.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))
        self.addCleanup(cleanup)
        return Store(make_conninfo(dsn, options='-c search_path=' + schema))

    def setUp(self):
        self.store=self.fresh_store()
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

    def test_recent_environment_samples_survive_reload_and_backup(self):
        env=self.home.snapshot()['env']
        for reading in range(26):
            self.home.environment({**env,'automatic':False,'indoor':reading})
        saved=self.home.backup.export()
        restored=Home(self.store).snapshot()['env']
        self.assertEqual([row['indoor'] for row in restored['samples']],list(range(2,25)))
        self.assertEqual(restored['indoor'],25)
        self.assertEqual(restored['samples'],saved['env']['samples'])
        broken=copy.deepcopy(saved)
        broken['env']['samples'][3]['time']=0
        with self.assertRaises(Problem):
            self.home.backup.preview(broken)
        self.assertEqual(self.home.snapshot()['env'],restored)
        old=copy.deepcopy(saved)
        del old['env']['samples']
        preview=self.home.backup.preview(old)
        self.home.backup.restore({'backup':old,'previewToken':preview['previewToken']})
        self.assertFalse(self.home.snapshot()['env'].get('samples'))
        preview=self.home.backup.preview(saved)
        self.home.backup.restore({'backup':saved,'previewToken':preview['previewToken']})
        self.assertEqual(self.home.snapshot()['env']['samples'],restored['samples'])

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

    def test_local_model_only_proposes_validated_commands(self):
        query='麻烦把客厅主灯点亮一下'
        with patch('backend.local_language.normalize',return_value='打开客厅主灯') as model:
            plan=self.home.language({'query':query})
            self.assertEqual((plan['itemId'],plan['key'],plan['value']),('light','power',True))
            self.assertIn('本地模型',plan['reason'])
            self.assertFalse(self.home.snapshot()['commands'])
            result=self.home.language({**plan,'requestId':'local-model-confirmed'},execute=True)
            self.assertEqual(result['status'],'success')
            model.assert_called_once_with(query)
        for original,incorrect in [(query,'打开卧室空调'),('麻烦让客厅主灯的亮度变成35%','把客厅主灯亮度调到75%')]:
            with patch('backend.local_language.normalize',return_value=incorrect), self.assertRaises(Problem):
                self.home.language({'query':original})
        with patch('backend.local_language.normalize',return_value=None) as unavailable:
            self.assertEqual(self.home.language({'query':'关闭客厅主灯'})['value'],False)
            unavailable.assert_not_called()
            with self.assertRaises(Problem):
                self.home.language({'query':query})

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

    def test_inventory_roundtrip_skips_existing_and_restores_missing_ids(self):
        rows=self.home.snapshot()['items']
        before=len(rows)
        self.home.command('light',{'key':'brightness','value':43,'requestId':'after-export'})
        history=self.home.history('light')
        self.home.remove('item','window-living')
        result=self.home.import_items({'items':rows})
        self.assertEqual(result,{'count':1,'skipped':before-1})
        self.assertEqual(self.item('window-living')['wallId'],'w1')
        self.assertEqual(self.item('light')['state']['brightness'],43)
        self.assertEqual(self.home.history('light'),history)
        self.assertEqual(self.home.import_items({'items':rows}),{'count':0,'skipped':before})
        robot=next(i for i in rows if i['id']=='cleaner')
        robot['dock']=[robot['x'],robot['y']]
        robot['x']+=.25
        self.home.remove('item','cleaner')
        self.assertEqual(self.home.import_items({'items':[robot]})['count'],1)
        self.assertEqual(self.item('cleaner')['dock'],robot['dock'])
        with self.assertRaises(Problem):
            self.home.cleaning.control('recharge',{'robotId':'cleaner'})
        new={'id':'new-seat','typeId':'diningChair','roomId':'living','name':'椅子','x':2,'y':3}
        for bad in [new,{**new,'id':'light'},{**new,'id':'wrong-room','x':11,'y':7},{**new,'id':'chair-with-dock','dock':[1,2]}]:
            with self.assertRaises(Problem):
                self.home.import_items({'items':[new,bad]})
            self.assertEqual(len(self.home.snapshot()['items']),before)
        without_id={k:v for k,v in new.items() if k!='id'}
        self.assertEqual(self.home.import_items({'items':[without_id]})['count'],1)

    def test_showcase_preview_apply_and_undo(self):
        self.home.room({'name':'会客室'},'living')
        self.home.assistant.save_profile({'roomId':'living','brightness':41,'temperature':24.5,'suggestions':False})
        original=self.home.backup.export()
        display=self.home.backup.showcase()
        self.assertEqual(len(display['rooms']),6)
        self.assertAlmostEqual(sum(r['width']*r['depth'] for r in display['rooms']),96)
        self.assertGreaterEqual(len(display['items']),80)
        self.assertEqual(len(original['items']),len(self.home.snapshot()['items']))
        openings=[i for i in display['items'] if self.home.types[i['typeId']]['model'].get('mount')]
        self.assertEqual(len(openings),12)
        self.assertTrue(all(i.get('wallId') for i in openings))
        prepared=self.home.backup.showcase(prepare=True)
        self.assertIn('会客室',prepared['missingSceneRooms'])
        self.home.room({'floorFinish':'terrazzo'},'living')
        with self.assertRaises(Problem):
            self.home.backup.restore(prepared)
        self.home.backup.restore(self.home.backup.showcase(prepare=True))
        house=self.home.snapshot()
        self.assertEqual(house['preferences'],original['preferences'])
        self.assertEqual(house['scenes'],original['scenes'])
        self.assertEqual(house['env']['updatedAt'],original['env']['updatedAt'])
        self.assertEqual(self.item('sy-cushion')['roomId'],'living')
        self.assertEqual(self.item('sy-shelf-guides')['shelfLevel'],2)
        with self.assertRaises(Problem):
            self.home.save_item({'shelfLevel':9},'sy-shelf-guides')
        self.home.save_item({'shelfLevel':3},'sy-shelf-guides')
        saved=next(i for i in self.home.backup.export()['items'] if i['id']=='sy-shelf-guides')
        self.assertEqual(saved['shelfLevel'],3)
        self.home.save_item({'shelfLevel':None},'sy-shelf-guides')
        self.assertNotIn('shelfLevel',self.item('sy-shelf-guides'))
        for room in house['rooms']:
            with self.subTest(room=room['name']):
                plan=self.home.cleaning.preview({'roomId':room['id'],'robotId':'sy-robot'})
                self.assertGreater(plan['total'],0)
                self.assertGreaterEqual(plan['reachable']/plan['total'],.95)
        undo=self.home.backup.preview(undo=True)
        self.home.backup.restore({'previewToken':undo['previewToken']},undo=True)
        restored=self.home.snapshot()
        self.assertEqual([i['id'] for i in restored['items']],[i['id'] for i in original['items']])
        self.assertEqual(next(r for r in restored['rooms'] if r['id']=='living')['floorFinish'],'terrazzo')

    def test_room_finishes_and_ceiling_device(self):
        with self.assertRaises(Problem):
            self.home.room({'floorFinish':'unknown'},'living')
        request={'robotId':'cleaner','roomId':'living'}
        plan=self.home.cleaning.preview(request)
        self.home.room({'floorFinish':'walnut'},'living')
        self.assertEqual(self.home.cleaning.preview(request)['previewToken'],plan['previewToken'])
        self.assertEqual(next(r for r in self.home.backup.export()['rooms'] if r['id']=='living')['floorFinish'],'walnut')
        self.home.backup.restore(self.home.backup.showcase(prepare=True))
        result=self.home.command('sy-fan',{'key':'fan_speed','value':'high','requestId':'fan-high'})
        self.assertEqual(result['status'],'success')
        self.assertEqual(self.item('sy-fan')['state']['fan_speed'],'high')

    def test_wall_art_mounts_on_the_room_side_and_follows_its_wall(self):
        row={'name':'三联画','typeId':'terraRelief','x':4.23,'y':.09,'roomId':'living'}
        art=self.home.save_item(row)
        self.assertEqual((art['wallId'],art['wallSide']),('w1',1))
        self.assertAlmostEqual(art['y'],.06+self.home.types['terraRelief']['depth']/2)
        with self.assertRaises(Problem):
            self.home.save_item({**row,'x':4,'y':2})
        with self.assertRaises(Problem):
            self.home.save_item({**row,'x':1.7})
        self.home.wall({'y1':.1,'y2':.1},'w1')
        self.assertAlmostEqual(self.item(art['id'])['y'],art['y']+.1)
        exported=self.home.backup.export()
        self.assertEqual(next(i for i in exported['items'] if i['id']==art['id'])['wallSide'],1)

    def test_room_coordinates_and_legacy_backup_preview(self):
        with self.assertRaises(Problem):
            self.home.save_item({'x':10,'y':6,'roomId':'living'},'light')
        self.assertEqual(self.item('light')['roomId'],'living')
        backup=self.home.backup.export()
        light=next(i for i in backup['items'] if i['id']=='light')
        light.update(x=10,y=6)
        preview=self.home.backup.preview(backup)
        self.assertEqual(preview['roomCorrections'],[{'name':light['name'],'room':'书房'}])
        self.home.backup.restore({'backup':backup,'previewToken':preview['previewToken']})
        self.assertEqual(self.item('light')['roomId'],'study')

    def test_robot_avoids_floor_devices_and_can_return_after_restoring(self):
        from backend.route import Grid
        cleaner=self.home.cleaning
        with self.store.transaction(write=True) as db:
            robot=self.store.get(db,'item','cleaner')
            dock=[robot['x'],robot['y']]
            geom=cleaner.geometry(db,'cleaner')
            grid=Grid(geom)
            for ident in ['light','dry']:
                obstacle=self.store.get(db,'item',ident)
                self.assertFalse(grid.free((obstacle['x'],obstacle['y'])))
                self.assertIn([obstacle['x'],obstacle['y'],obstacle['rotation'],
                               self.home.types[obstacle['typeId']]['width'],self.home.types[obstacle['typeId']]['depth']],geom[2])
            route=cleaner.plan(db,{'robotId':'cleaner','roomId':'living'})['route']
            x,y=next(p for p in route if list(p)!=dock)
            robot.update(dock=dock,x=x,y=y)
            self.store.put(db,'item',robot)
        with patch.object(cleaner,'launch'):
            cleaner.control('return',{'robotId':'cleaner'})
        with self.store.transaction(write=True) as db:
            task=cleaner.current(db)
            self.assertEqual(task['phase'],'returning')
            while cleaner.tick(db,task):
                pass
            self.assertEqual(cleaner.current(db)['phase'],'returned')
        cleaner.control('recharge',{'robotId':'cleaner'})
        self.assertEqual(self.item('cleaner')['state']['battery'],100)

    def test_scene_results_distinguish_missing_targets_and_successful_steps(self):
        rule={'type':'lamp','room':'玄关','key':'power','value':True,'delay':0}
        scene={'name':'照明检查','description':'检查有无可执行的设备','condition':'any','steps':[rule]}
        self.home.scene_config('check',scene)
        run=self.completed(self.home.start_scene('check')['id'])
        self.assertEqual(run['status'],'skipped')
        self.assertEqual(run['steps'][0]['blockedBy'],'missing_device')
        self.home.scene_config('check',{**scene,'steps':[rule,{**rule,'room':'客厅'}]})
        self.assertEqual(self.completed(self.home.start_scene('check')['id'])['status'],'partial')
        self.home.save_item({'connection':'timeout'},'light')
        self.home.scene_config('check',{**scene,'steps':[{**rule,'room':'客厅'}]})
        self.assertEqual(self.completed(self.home.start_scene('check')['id'])['status'],'failed')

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

    def test_openings_follow_walls_and_restore_atomically(self):
        window=self.item('window-living')
        self.assertEqual(window['wallId'],'w1')
        backup=self.home.backup.export()
        self.home.wall({'x2':11.7,'y2':.15},'w1')
        moved=self.item('window-living')
        self.assertAlmostEqual(moved['x'],11.7*window['wallT'],places=5)
        self.assertAlmostEqual(moved['y'],.15*window['wallT'],places=5)
        with self.assertRaises(Problem):
            self.home.remove('wall','w1')
        with self.assertRaises(Problem):
            self.home.save_item(dict(name='重叠窗',roomId='living',typeId='casement',x=moved['x'],y=moved['y']))
        preview=self.home.backup.preview(backup)
        self.home.backup.restore({'backup':backup,'previewToken':preview['previewToken']})
        self.assertEqual(self.item('window-living')['wallId'],'w1')
        self.assertAlmostEqual(self.item('window-living')['x'],window['x'])
        from backend.openings import walkable_walls
        snap=self.home.snapshot()
        segments=walkable_walls(snap['walls'],snap['items'],self.home.types)
        self.assertTrue(any(w['id']=='w11-0' for w in segments))
        self.assertTrue(any(w['id']=='w1' for w in segments))

    def test_legacy_sqlite_migration_preserves_layout_and_history(self):
        target=self.fresh_store()
        snap=self.home.snapshot()
        item=next(i for i in snap['items'] if i['id']=='light')
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'legacy.sqlite3'
            with sqlite3.connect(source) as old:
                for table, rows in [('item',[item]),('room',snap['rooms']),('setting',[snap['env']])]:
                    old.execute(f'CREATE TABLE {table}(id text,body text)')
                    old.executemany(f'INSERT INTO {table} VALUES(?,?)',[(r['id'],json.dumps(r)) for r in rows])
                old.execute('CREATE TABLE state_log(id integer primary key,item_id text,body text)')
                old.execute('INSERT INTO state_log(item_id,body) VALUES(?,?)',('light',json.dumps({'time':123,'state':{'brightness':47}})))
            old.close()
            migrate(source,target)
            with self.assertRaises(ValueError):
                migrate(source,target)
            with target.transaction() as db:
                self.assertEqual(target.get(db,'item','light'),item)
                self.assertEqual(target.history(db,'light'),[{'time':123,'state':{'brightness':47}}])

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


    def test_scene_run_can_be_reverted_once(self):
        scene=self.home.scene_config('test-undo',{'name':'撤销测试','description':'撤销一次场景','condition':'any',
            'steps':[{'type':'lamp','room':'客厅','key':'brightness','value':15,'delay':0}]})
        before=self.item('light')['state']['brightness']
        run=self.home.start_scene(scene['id'])
        done=self.completed(run['id'])
        self.assertEqual(done['status'],'success')
        self.assertEqual(done['steps'][0]['before'],before)
        self.assertEqual(self.item('light')['state']['brightness'],15)
        reverted=self.home.revert_scene_run(run['id'])
        self.assertEqual(self.item('light')['state']['brightness'],before)
        self.assertTrue(reverted['revertedAt'])
        self.assertEqual(reverted['revert'][0]['status'],'success')
        self.assertEqual(reverted['revert'][0]['value'],before)
        # 同一运行只撤销一次：重复调用不再发命令、不再改状态
        count=len(self.home.snapshot()['commands'])
        again=self.home.revert_scene_run(run['id'])
        self.assertEqual(again['revertedAt'],reverted['revertedAt'])
        self.assertEqual(len(self.home.snapshot()['commands']),count)
        undo=[c for c in self.home.snapshot()['commands'] if c['source']=='undo']
        self.assertEqual(len(undo),1)
        self.assertEqual(undo[0]['value'],before)
        # 撤销是用户意图：写回执，且记入手动接管，600 秒内自动策略让位
        self.assertGreater(self.item('light')['holdUntil'],time.time())

    def test_scene_revert_skips_devices_changed_afterwards(self):
        scene=self.home.scene_config('test-undo-2',{'name':'撤销保护','description':'变化后不覆盖','condition':'any',
            'steps':[{'type':'lamp','room':'客厅','key':'brightness','value':20,'delay':0}]})
        run=self.home.start_scene(scene['id'])
        self.completed(run['id'])
        self.assertEqual(self.item('light')['state']['brightness'],20)
        self.home.command('light',{'key':'brightness','value':55,'requestId':'after-scene'})
        reverted=self.home.revert_scene_run(run['id'])
        self.assertEqual(reverted['revert'][0]['status'],'skipped')
        self.assertEqual(self.item('light')['state']['brightness'],55)

    def test_scene_revert_requires_finished_undoable_run(self):
        with self.assertRaises(Problem):
            self.home.revert_scene_run('missing-run')
        scene=self.home.scene_config('test-undo-3',{'name':'无动作','description':'只有不存在的设备','condition':'any',
            'steps':[{'type':'lamp','room':'不存在的房间','key':'power','value':True,'delay':0}]})
        run=self.home.start_scene(scene['id'])
        self.completed(run['id'])
        with self.assertRaises(Problem) as caught:
            self.home.revert_scene_run(run['id'])
        self.assertEqual(caught.exception.status,409)


if __name__=='__main__':
    unittest.main()
