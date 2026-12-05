package app.web.tymvera.twa;
import org.json.*;
import java.util.*;
import java.text.SimpleDateFormat;

/** Projects the same saved routine rules locally, including per-day exceptions. */
final class NativePlan {
 static JSONObject object(JSONObject parent,String key){JSONObject o=parent.optJSONObject(key);return o==null?new JSONObject():o;}
 static long time(String date,String start)throws Exception{SimpleDateFormat f=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US);return f.parse(date+" "+start).getTime();}
 static JSONObject revision(JSONObject template,String date)throws JSONException{
  JSONArray versions=template.optJSONArray("versions");
  if(versions==null)return template;
  JSONObject selected=null;
  for(int i=0;i<versions.length();i++){
   JSONObject version=versions.getJSONObject(i);
   String effective=version.optString("effectiveFrom");
   if(effective.compareTo(date)<=0&&(selected==null||effective.compareTo(selected.optString("effectiveFrom"))>0))selected=version;
  }
  return selected;
 }
 static JSONArray rows(JSONObject plan)throws Exception{return rows(plan,false);}
 static JSONArray rows(JSONObject plan,boolean includeStarts)throws Exception{
  List<JSONObject> output=new ArrayList<>();JSONObject routines=object(plan,"routines"),days=object(plan,"days"),templates=object(plan,"templates"),modes=object(plan,"dayModes");
  Calendar calendar=Calendar.getInstance();SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd",Locale.US);String today=format.format(calendar.getTime());
  long now=System.currentTimeMillis();
  calendar.add(Calendar.DAY_OF_YEAR,-1);
  for(int offset=-1;offset<8;offset++,calendar.add(Calendar.DAY_OF_YEAR,1)){
   String date=format.format(calendar.getTime());int weekday=calendar.get(Calendar.DAY_OF_WEEK)-1;
   if(date.compareTo(plan.optString("trackingStart","0000-00-00"))<0)continue;
   JSONObject recorded=object(days,date),mode=object(modes,date);Map<String,JSONObject> visible=new LinkedHashMap<>();
   String templateId=mode.optString("templateId","");JSONObject template=revision(object(templates,templateId),date);
   if(templateId.isEmpty()||"null".equals(templateId)){
    long latest=-1;
    for(Iterator<String> keys=templates.keys();keys.hasNext();){String key=keys.next();JSONObject candidate=revision(templates.getJSONObject(key),date);if(candidate==null)continue;JSONArray auto=candidate.optJSONArray("autoDays");boolean matches=false;if(auto!=null)for(int j=0;j<auto.length();j++)if(auto.getInt(j)==weekday)matches=true;
     if(matches&&!candidate.optBoolean("deleted")&&date.compareTo(candidate.optString("from","0000-00-00"))>=0&&(candidate.optLong("updatedAt")>latest||candidate.optLong("updatedAt")==latest&&key.compareTo(templateId)<0)){latest=candidate.optLong("updatedAt");templateId=key;template=candidate;}
    }
   }
   JSONArray definitions=mode.optJSONArray("blocks");
   if(definitions==null&&template!=null)definitions=template.optJSONArray("blocks");
   if(!templateId.isEmpty()&&!"null".equals(templateId)&&(definitions!=null||templates.has(templateId))){
    if(definitions!=null)for(int i=0;i<definitions.length();i++){JSONObject b=definitions.getJSONObject(i),old=recorded.optJSONObject(b.getString("id"));if(old!=null&&old.optBoolean("deleted"))continue;visible.put(b.getString("id"),old!=null&&(old.optBoolean("completed")||old.optInt("actualMinutes")>0||(old.optBoolean("customized")&&templateId.equals(old.optString("planVersionId"))))?old:b);}
    for(Iterator<String> keys=recorded.keys();keys.hasNext();){String key=keys.next();JSONObject b=recorded.getJSONObject(key);if(!b.optBoolean("deleted")&&(b.optBoolean("completed")||b.optInt("actualMinutes")>0||(b.optBoolean("dayOnly")&&templateId.equals(b.optString("planVersionId")))))visible.putIfAbsent(key,b);}
   }else{
    for(Iterator<String> keys=recorded.keys();keys.hasNext();){String key=keys.next();JSONObject b=recorded.getJSONObject(key);if(b.isNull("planVersionId")||!b.has("planVersionId")||b.optBoolean("completed")||b.optInt("actualMinutes")>0||b.optBoolean("dayOnly"))visible.put(key,b);}
    for(Iterator<String> keys=routines.keys();keys.hasNext();){String key=keys.next();JSONObject root=routines.getJSONObject(key);String id="r-"+root.getString("id");JSONObject existing=visible.get(id);if(existing!=null&&(existing.optBoolean("deleted")||existing.optBoolean("customized")||existing.optBoolean("completed")||existing.optInt("actualMinutes")>0||date.compareTo(today)<=0))continue;
     JSONObject rule=null;JSONArray versions=root.optJSONArray("versions");if(versions==null)rule=root;else for(int i=0;i<versions.length();i++){JSONObject v=versions.getJSONObject(i);if(v.optString("effectiveFrom").compareTo(date)<=0&&(rule==null||v.optString("effectiveFrom").compareTo(rule.optString("effectiveFrom"))>0))rule=v;}
     boolean scheduled=false;if(rule!=null&&!rule.optBoolean("deleted")&&date.compareTo(root.optString("from",today))>=0){JSONArray weekdays=rule.optJSONArray("days");if(weekdays!=null)for(int i=0;i<weekdays.length();i++)if(weekdays.getInt(i)==weekday)scheduled=true;}
     if(scheduled)visible.put(id,rule);else visible.remove(id);
    }
   }
   for(Map.Entry<String,JSONObject> entry:visible.entrySet()){
    JSONObject block=entry.getValue();
    String start=block.optString("start");
    int duration=block.optInt("duration");
    if(block.optBoolean("deleted")||block.optBoolean("completed")||duration<1||duration>1440||
       !start.matches("([01][0-9]|2[0-3]):[0-5][0-9]"))continue;
    String name=block.optString("name","Your block");
    if(includeStarts){
     long startTime=time(date,start);
     if(startTime>now)output.add(reminder(date,entry.getKey(),name,startTime,false));
    }
    int endMinutes=Integer.parseInt(start.substring(0,2))*60+Integer.parseInt(start.substring(3))+duration;
    Calendar endDate=(Calendar)calendar.clone();
    if(endMinutes>=1440)endDate.add(Calendar.DAY_OF_YEAR,1);
    String end=String.format(Locale.US,"%02d:%02d",(endMinutes/60)%24,endMinutes%60);
    long endTime=time(format.format(endDate.getTime()),end);
    if(endTime>now)output.add(reminder(date,entry.getKey(),name,endTime,true));
   }
  }
  output.sort(Comparator.comparingLong(row->row.optLong("time")));
  return new JSONArray(output);
 }
 static JSONObject reminder(String date,String blockId,String name,long time,boolean end)throws JSONException{
  return new JSONObject().put("id",date+":"+(end?"end:":"")+blockId)
   .put("name",name).put("time",time).put("end",end);
 }
}
