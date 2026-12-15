package app.web.tymvera.twa;

import android.app.*;
import android.content.*;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** Emulator-only integration check. No account, network, or UI automation required. */
public class NotificationSmokeInstrumentation extends Instrumentation {
 @Override public void onCreate(Bundle args){super.onCreate(args);mode=args==null?"":args.getString("mode","");start();}
 private String mode="";
 private String js(android.webkit.WebView web,String script)throws Exception{java.util.concurrent.CountDownLatch done=new java.util.concurrent.CountDownLatch(1);String[] result={""};runOnMainSync(()->web.evaluateJavascript(script,value->{result[0]=value;done.countDown();}));check(done.await(10,java.util.concurrent.TimeUnit.SECONDS),"JavaScript response timed out");return result[0];}
 private void waitFor(android.webkit.WebView web,String expression)throws Exception{long until=System.currentTimeMillis()+30000;while(System.currentTimeMillis()<until){if("true".equals(js(web,expression)))return;Thread.sleep(100);}throw new AssertionError("Page condition failed: "+expression);}
 private void back(MainActivity activity,android.webkit.WebView web,String text)throws Exception{runOnMainSync(()->activity.getOnBackPressedDispatcher().onBackPressed());waitFor(web,"document.querySelector('h1')?.textContent.includes("+JSONObject.quote(text)+")");check(!activity.isFinishing(),"Back closed the app");}
 private android.webkit.WebView findWebView(android.view.View view) {
  if (view instanceof android.webkit.WebView) return (android.webkit.WebView) view;
  if (view instanceof android.view.ViewGroup) {
   android.view.ViewGroup group = (android.view.ViewGroup) view;
   for (int i = 0; i < group.getChildCount(); i++) {
    android.webkit.WebView child = findWebView(group.getChildAt(i));
    if (child != null) return child;
   }
  }
  return null;
 }
 private android.webkit.WebView plannerView(MainActivity activity) {
  java.util.concurrent.atomic.AtomicReference<android.webkit.WebView> result = new java.util.concurrent.atomic.AtomicReference<>();
  runOnMainSync(() -> result.set(findWebView(activity.findViewById(android.R.id.content))));
  if (result.get() == null) throw new AssertionError("Planner WebView missing");
  return result.get();
 }
 private void authGate()throws Exception{
  MainActivity activity=(MainActivity)startActivitySync(new Intent(getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  android.webkit.WebView web=plannerView(activity);
  waitFor(web,"document.querySelector('h1')?.textContent==='Sign in to Tymvera'");
  check("true".equals(js(web,"!!document.querySelector('.google-button')&&!document.querySelector('nav')")),"Expected Google sign-in before the planner");
 }
 private void navigation()throws Exception{
  MainActivity activity=(MainActivity)startActivitySync(new Intent(getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
  android.webkit.WebView web=plannerView(activity);
  waitFor(web,"typeof window.__tymveraHandleBack==='function'&&!!document.querySelector('nav button')");
  js(web,"[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()==='Progress').click()");waitFor(web,"document.querySelector('h1')?.textContent.includes('progress')");
  js(web,"[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()==='Account').click()");waitFor(web,"document.querySelector('h1')?.textContent.includes('Your space')");
  js(web,"[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Manage versions').click()");waitFor(web,"document.querySelector('h1')?.textContent.includes('Version controls')");
  back(activity,web,"Your space");back(activity,web,"progress");back(activity,web,"Today");
  check("false".equals(js(web,"window.__tymveraHandleBack()")),"Root Back should allow leaving only after page history is exhausted");
 }
 private void updateDownload()throws Exception{
  Context c=getTargetContext();JSONObject info=AppUpdater.check(c,true);check(info.getBoolean("available"),"Expected a newer published release for the test baseline");
  c.getSharedPreferences("updater_smoke",0).edit().putString("data","retained").commit();
  AppUpdater.start(c);long until=System.currentTimeMillis()+180000;JSONObject status=null;
  while(System.currentTimeMillis()<until){status=AppUpdater.status(c);String stage=status.getString("state");if(stage.equals("ready"))break;if(stage.equals("error"))throw new AssertionError(status.optString("error"));Thread.sleep(500);}
  check(status!=null&&"ready".equals(status.getString("state")),"Update download did not become ready");
  Intent install=AppUpdater.installIntent(c);check("content".equals(install.getData().getScheme()),"Installer must use a private content URI");
  check(install.getData().getAuthority().equals(c.getPackageName()+".updates"),"Wrong file provider");
  check((install.getFlags()&Intent.FLAG_GRANT_READ_URI_PERMISSION)!=0,"Installer cannot read the APK");
  check(c.getPackageManager().resolveActivity(install,0)!=null,"No Android package installer found");
  if(!AppUpdater.installAllowed(c))check(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES.equals(AppUpdater.prepareInstaller(c).getAction()),"Missing source-permission handoff");
  try(java.io.FileOutputStream corrupt=new java.io.FileOutputStream(AppUpdater.readyFile(c),true)){corrupt.write(0);}
  boolean rejected=false;try{AppUpdater.installIntent(c);}catch(Exception expected){rejected=true;}check(rejected,"Tampered APK was accepted");
  AppUpdater.prefs(c).edit().putString("state","downloading").apply();check("ready".equals(AppUpdater.status(c).getString("state")),"Could not restore verified update after tamper test");
 }
 private void updateVerify()throws Exception{
  Context c=getTargetContext();android.content.pm.PackageInfo installed=c.getPackageManager().getPackageInfo(c.getPackageName(),0);
  check("3.3.0".equals(installed.versionName),"New version was not installed");
  check("retained".equals(c.getSharedPreferences("updater_smoke",0).getString("data","")),"App data did not survive update");
  JSONObject info=AppUpdater.check(c,true);check(!info.getBoolean("available"),"Update must be hidden when current");
 }
 private void check(boolean value,String message){if(!value)throw new AssertionError(message);}
 private void checkLogo(Context c,Notification notification,String message){
  check(notification!=null&&notification.getLargeIcon()!=null,message+": no image");
  android.graphics.drawable.Drawable drawable=notification.getLargeIcon().loadDrawable(c);
  check(drawable instanceof android.graphics.drawable.BitmapDrawable,message+": not a bitmap");
  android.graphics.Bitmap actual=((android.graphics.drawable.BitmapDrawable)drawable).getBitmap(),original=ReminderStore.brandLogo(c);
  android.graphics.Bitmap expected=android.graphics.Bitmap.createScaledBitmap(original,actual.getWidth(),actual.getHeight(),true);
  long difference=0;for(int y=0;y<actual.getHeight();y++)for(int x=0;x<actual.getWidth();x++){int a=actual.getPixel(x,y),b=expected.getPixel(x,y);for(int shift=0;shift<32;shift+=8)difference+=Math.abs(((a>>>shift)&255)-((b>>>shift)&255));}
  double average=difference/(actual.getWidth()*actual.getHeight()*4.0);
  Bundle evidence=new Bundle();evidence.putString("stream","Logo pixels: supplied "+original.getWidth()+"x"+original.getHeight()+", Android "+actual.getWidth()+"x"+actual.getHeight()+", mean channel difference "+average+"\n");sendStatus(1,evidence);
  check(average<2,message+": pixel difference "+average);
 }
 private Notification find(Context c,int id){for(StatusBarNotification n:c.getSystemService(NotificationManager.class).getActiveNotifications())if(n.getId()==id)return n.getNotification();return null;}
 private Notification awaitNotification(Context c,int id,boolean large)throws Exception{long until=System.currentTimeMillis()+5000;Notification n=null;while(System.currentTimeMillis()<until){n=find(c,id);if(n!=null&&(!large||n.getLargeIcon()!=null))return n;Thread.sleep(50);}return n;}
 @Override public void onStart(){
  if("updateDownload".equals(mode)||"updateVerify".equals(mode)){Bundle result=new Bundle();try{if(mode.equals("updateDownload"))updateDownload();else updateVerify();result.putString("stream","PASS "+mode+"\n");finish(Activity.RESULT_OK,result);}catch(Throwable e){result.putString("stream","FAIL "+mode+": "+e+"\n");finish(Activity.RESULT_CANCELED,result);}return;}

  if("authGate".equals(mode)){Bundle result=new Bundle();try{authGate();result.putString("stream","PASS Google sign-in required before native planner.\n");finish(Activity.RESULT_OK,result);}catch(Throwable e){result.putString("stream","FAIL native sign-in gate: "+e+"\n");finish(Activity.RESULT_CANCELED,result);}return;}

  if("navigation".equals(mode)){Bundle result=new Bundle();try{navigation();result.putString("stream","PASS native Back: presets -> Account -> Progress -> Today; root exit allowed only after history.\n");finish(Activity.RESULT_OK,result);}catch(Throwable e){result.putString("stream","FAIL native Back: "+e+"\n");finish(Activity.RESULT_CANCELED,result);}return;}
  Context c=getTargetContext();Bundle result=new Bundle();String id="";int code=Activity.RESULT_OK;
  try{
   c.getSystemService(NotificationManager.class).cancel(923401);c.getSystemService(NotificationManager.class).cancel(923402);
   ReminderStore.test(c);Notification test=awaitNotification(c,923401,true);
   check(test!=null,"Test notification missing from Android notification manager");
   check(test.getSmallIcon().getResId()==R.drawable.ic_tymvera_monochrome,"Wrong small icon");
   check(test.color==android.graphics.Color.rgb(41,82,207),"Wrong app accent");
   check(Notification.CATEGORY_REMINDER.equals(test.category),"Wrong category");
   check(test.contentIntent!=null,"Missing tap action");
   checkLogo(c,test,"Notification card uses the wrong logo");
   c.getSystemService(NotificationManager.class).notify(923403,new androidx.core.app.NotificationCompat.Builder(c,ReminderStore.CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Legacy card branding check").setContentText("Existing notification").setContentIntent(test.contentIntent).build());
   check(awaitNotification(c,923403,false)!=null,"Legacy test card was not posted");
   ReminderStore.prefs(c).edit().putInt("notification_brand",4).apply();ReminderStore.channel(c);
   Notification refreshed=awaitNotification(c,923403,true);check(refreshed!=null&&refreshed.getLargeIcon()!=null,"Existing card was not refreshed");
   checkLogo(c,refreshed,"Existing card retained its old logo");
   String date=new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date());
   String missed=date+":smoke-missed";long now=System.currentTimeMillis();
   ReminderStore.prefs(c).edit().remove("done:"+missed).putBoolean("enabled",true).putString("plan","{}").putLong("updated",now-600000).putString("scheduled_rows",new JSONArray().put(new JSONObject().put("id",missed).put("name","Missed smoke block").put("end",true).put("time",now-300000)).toString()).apply();
   ReminderStore.schedule(c);
   check(awaitNotification(c,923402,false)!=null,"Missing recent missed-reminder summary");
   check(ReminderStore.prefs(c).getBoolean("done:"+missed,false),"Missed reminder receipt not saved");
   check(ReminderStore.exact(c),"Allow exact alarms for this emulator test");
   long time=((System.currentTimeMillis()+20000+59999)/60000)*60000;
   Date starts=new Date(time-60000);
   String startDate=new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(starts);
   String start=new SimpleDateFormat("HH:mm",Locale.US).format(starts);
   id=startDate+":end:smoke-background";
   c.getSystemService(NotificationManager.class).cancel(id.hashCode());
   ReminderStore.prefs(c).edit().remove("done:"+id).putBoolean("includeStarts",false).apply();
   JSONObject block=new JSONObject().put("id","smoke-background").put("name","Background smoke block").put("start",start).put("duration",1);
   ReminderStore.save(c,new JSONObject().put("days",new JSONObject().put(startDate,new JSONObject().put("smoke-background",block))));
   check(ReminderStore.status(c).getInt("scheduled")==1,"Expected exactly one scheduled end alarm");
   Bundle waiting=new Bundle();waiting.putString("stream","Waiting for the scheduled block end with the app closed.\n");sendStatus(1,waiting);
   long deadline=time+25000;while(System.currentTimeMillis()<deadline&&find(c,id.hashCode())==null)Thread.sleep(500);
   Notification ended=find(c,id.hashCode());
   check(ended!=null,"Background end alarm did not post a notification");
   check(ended.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("has ended"),"End notification uses the wrong message");
   check(ReminderStore.prefs(c).getBoolean("done:"+id,false),"Background alarm delivery receipt missing");
   result.putString("stream","PASS current full-colour card logo, old-card refresh, app icon/accent, tap action, missed-reminder summary and real background task-end alarm delivery.\n");
  }catch(Throwable e){result.putString("stream","FAIL "+e+"\n");code=Activity.RESULT_CANCELED;}
  finally{
   if(!id.isEmpty())c.getSystemService(AlarmManager.class).cancel(ReminderStore.alarm(c,id,"",0));
   ReminderStore.prefs(c).edit().putBoolean("enabled",false).putString("scheduled_rows","[]").apply();ReminderStore.schedule(c);
  }
  finish(code,result);
 }
}
