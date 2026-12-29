import {describe, it, expect} from 'vitest';
import {emptyPlan, blocksForDay, dayStats, saveRoutineVersion, selectDayVersion, renameTask, mergePlans, blockEnd, recordTaskTime, visibleRoutineVersions} from '../src/planner/model';
import {progressSeries, taskTotals, groupProgress, periodStats} from '../src/planner/progress';
import {editedProgress, toggleCompletion} from '../src/planner/model';
const row=(id,weight=2,extra={})=>({id,name:id,start:'09:00',duration:120,weight,updatedAt:10,...extra});
function plan(){return {...emptyPlan(),trackingStart:'2026-11-01',templates:{weekday:{id:'weekday',name:'Weekdays',autoDays:[1,2,3,4,5],blocks:[row('study',4)],updatedAt:10},sat:{id:'sat',name:'Saturday',autoDays:[6],blocks:[row('gym',2)],updatedAt:10},sun:{id:'sun',name:'Sunday',autoDays:[0],blocks:[row('skills',4)],updatedAt:10}}};}
describe('Weighted automatic day presets',()=>{
 it('recalculates weighted time after a shorter log, overtime, a manual check and a clear',()=>{
  const date='2026-11-02';
  let p=plan();
  p.templates.weekday.blocks.push(row('walk',1,{duration:30}));
  const stats=()=>dayStats(blocksForDay(p,date));
  p=recordTaskTime(p,date,'study',60);
  expect(stats()).toMatchObject({percent:40,done:0,minutes:60});
  p=toggleCompletion(p,date,'study');
  expect(stats()).toMatchObject({percent:80,done:1,minutes:60});
  p=recordTaskTime(p,date,'study',180);
  expect(stats()).toMatchObject({percent:120,done:1,minutes:180});
  const study=p.days[date].study;
  Object.assign(study,editedProgress(study,30,120));
  expect(stats()).toMatchObject({percent:20,done:0,minutes:30});
  Object.assign(study,editedProgress(study,30,20),{duration:20});
  expect(stats()).toMatchObject({percent:120,done:1});
  Object.assign(study,editedProgress(study,null,20));
  expect(stats()).toMatchObject({percent:0,done:0,minutes:0});
 });
 it('totals raw points across days, including overtime, rather than averaging percentages',()=>{
  const a=dayStats([row('Study',4,{actualMinutes:180})]);
  const b=dayStats([row('Walk',1,{actualMinutes:10})]);
  expect(periodStats([a,b])).toMatchObject({percent:121.7,totalWeight:5,minutes:190});
  expect(periodStats([]).percent).toBe(0);
  expect(dayStats([row('Study',4,{actualMinutes:1,duration:240})]).percent).toBe(0.4);
 });
 it('awards extra priority points beyond full completion and preserves bonus in graphs',()=>{
  let p=plan();p=recordTaskTime(p,'2026-11-02','study',180);
  expect(dayStats(blocksForDay(p,'2026-11-02'))).toMatchObject({percent:150,doneWeight:6,totalWeight:4,done:1});
  expect(progressSeries(p,1,'','2026-11-02')[0].percent).toBe(150);
  expect(groupProgress(progressSeries(p,90,'','2026-11-02')).at(-1).doneWeight).toBe(6);
 });
 it('records partial hours proportionally, fills planned time, and clears it without changing the preset',()=>{
  let p=plan(); const date='2026-11-02';
  p=recordTaskTime(p,date,'study',90); expect(dayStats(blocksForDay(p,date)).percent).toBe(75); expect(p.days[date].study.completed).toBe(false);
  p=recordTaskTime(p,date,'study',120); expect(dayStats(blocksForDay(p,date)).percent).toBe(100); expect(p.days[date].study.completed).toBe(true);
  p=recordTaskTime(p,date,'study',0); expect(dayStats(blocksForDay(p,date)).percent).toBe(0); expect(p.templates.weekday.blocks[0].duration).toBe(120);
  expect(()=>recordTaskTime(p,date,'study',1441)).toThrow();expect(()=>recordTaskTime(p,date,'study',2.5)).toThrow();
 });
 it('switches weekday, Saturday and Sunday without saving daily selections',()=>{
  const p=plan(); expect(blocksForDay(p,'2026-11-02')[0].name).toBe('study'); expect(blocksForDay(p,'2026-11-07')[0].name).toBe('gym'); expect(blocksForDay(p,'2026-11-08')[0].name).toBe('skills'); expect(blocksForDay(p,'2026-10-31')).toEqual([]);
 });
 it('overrides one date and returns to automatic, preserving completions',()=>{
  let p=plan(); p.days['2026-11-07']={gym:row('gym',2,{completed:true})}; p=selectDayVersion(p,'2026-11-07','weekday');
  expect(blocksForDay(p,'2026-11-07').map(b=>b.name).sort()).toEqual(['gym','study']); expect(blocksForDay(p,'2026-11-08')[0].name).toBe('skills');
 });
 it('keeps partially logged work when switching presets',()=>{
  let p=plan();p=recordTaskTime(p,'2026-11-07','gym',30);p=selectDayVersion(p,'2026-11-07','weekday');
  expect(blocksForDay(p,'2026-11-07').find(b=>b.id==='gym')).toMatchObject({actualMinutes:30,completed:false});
 });
 it('weights by importance rather than long duration and aggregates charts consistently',()=>{
  const stats=dayStats([row('Study',4,{completed:true}),row('Rest',1,{duration:480})]); expect(stats.percent).toBe(80);
  const grouped=groupProgress(Array.from({length:35},(_,i)=>({date:`2026-11-${String((i%28)+1).padStart(2,'0')}`,done:1,total:2,minutes:120,totalWeight:5,doneWeight:4})));
  expect(grouped.every(g=>g.percent===80)).toBe(true);
 });
 it('keeps old schedule and weights after preset edits; rename preserves logged work',()=>{
  let p=plan();p=saveRoutineVersion(p,{...p.templates.weekday,blocks:[row('study',1,{duration:30})],updatedAt:20},'2026-11-05');
  expect(blocksForDay(p,'2026-11-02')[0].duration).toBe(120);expect(blocksForDay(p,'2026-11-06')[0].weight).toBe(1);
  p.days['2026-11-02']={study:row('study',4,{completed:true,actualMinutes:93})};p=renameTask(p,'study','StUdY');expect(blocksForDay(p,'2026-11-02')[0]).toMatchObject({name:'StUdY',actualMinutes:93,completed:true,weight:4});
 });
 it('splits any overnight task at midnight, including a range starting the next morning',()=>{
  const p=emptyPlan();p.days['2026-11-01']={night:row('Night shift',1,{start:'22:00',duration:480,completed:true})};
  expect(blockEnd(p.days['2026-11-01'].night)).toEqual({time:'06:00',nextDay:true});
  const series=progressSeries(p,2,'','2026-11-02');expect(series.map(d=>d.minutes)).toEqual([120,360]);expect(series.map(d=>d.done)).toEqual([1,0]);
  expect(taskTotals(p,['2026-11-02'])[0].minutes).toBe(360);
 });
 it('orders newly created versions first without moving an older one on edit',()=>{
  let p=plan();
  p=saveRoutineVersion(p,{id:'new',name:'New version',blocks:[],updatedAt:20},'2026-11-05');
  p=saveRoutineVersion(p,{...p.templates.weekday,updatedAt:30},'2026-11-05');
  expect(visibleRoutineVersions(p)[0].id).toBe('new');
 });
 it('can activate a blank version without dropping completed work',()=>{
  const date='2026-11-05';
  let p=plan();
  p.days[date]={done:row('done',2,{completed:true}),manual:row('manual',2,{dayOnly:true})};
  p=saveRoutineVersion(p,{id:'blank',name:'Blank version',blocks:[],updatedAt:20},date);
  p=selectDayVersion(p,date,'blank');
  expect(blocksForDay(p,date).map(b=>b.id)).toEqual(['done']);
 });
 it('refreshes the active version today while leaving prior snapshots intact',()=>{
  const today='2026-11-05';
  let p=selectDayVersion(plan(),'2026-11-04','weekday');
  p=selectDayVersion(p,today,'weekday');
  p=saveRoutineVersion(p,{...p.templates.weekday,blocks:[row('study',4,{start:'16:00'})],updatedAt:20},today);
  expect(blocksForDay(p,today)[0].start).toBe('16:00');
  expect(blocksForDay(p,'2026-11-04')[0].start).toBe('09:00');
 });
 it('does not resurrect reset progress from a stale device in either merge order',()=>{
  const old=plan(),fresh={...emptyPlan(),resetAt:100,trackingStart:'2026-11-01'};expect(mergePlans(old,fresh)).toEqual(fresh);expect(mergePlans(fresh,old)).toEqual(fresh);
 });
 it('does not leak uncompleted dayOnly blocks when switching presets and updates today when editing active preset',()=>{
  let p=plan();
  p.templates.monk={id:'monk',name:'Monk',autoDays:[0,6],blocks:[row('monk-study',4,{start:'10:00'})],updatedAt:10};
  p.days['2026-11-02']={oldAdhoc:{...row('oldAdhoc',2,{start:'10:30'}),dayOnly:true,planVersionId:'weekday'}};
  p=selectDayVersion(p,'2026-11-02','monk');
  expect(blocksForDay(p,'2026-11-02').map(b=>b.id)).toEqual(['monk-study']);
  p=saveRoutineVersion(p,{...p.templates.monk,blocks:[row('monk-study',4,{start:'10:00'}),row('monk-gym',3,{start:'06:30'})],updatedAt:25},'2026-11-02');
  expect(blocksForDay(p,'2026-11-02').map(b=>b.id)).toEqual(['monk-gym','monk-study']);
 });
});
