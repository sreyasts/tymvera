package app.web.tymvera.twa;
import android.annotation.SuppressLint;
import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.view.*;
import android.widget.FrameLayout;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.*;
import androidx.credentials.*;
import androidx.credentials.exceptions.*;
import androidx.webkit.WebViewAssetLoader;
import com.google.android.libraries.identity.googleid.*;
import com.google.firebase.*;
import com.google.firebase.auth.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {
 private FrameLayout rootContainer;
 private WebView web;
 private WebViewAssetLoader assetLoader;
 private String startUrl;
 private FirebaseAuth auth;
 private ValueCallback<Uri[]> fileResult;
 private final ExecutorService io=Executors.newSingleThreadExecutor(),updates=Executors.newSingleThreadExecutor();

 private boolean resolveDarkTheme(Configuration config){
  boolean systemDark=(config.uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
  return ReminderStore.prefs(this).contains("ui_dark")?ReminderStore.prefs(this).getBoolean("ui_dark",systemDark):systemDark;
 }

 private void applyAppearance(boolean dark){
  int bgColor=Color.parseColor(dark?"#0b1530":"#ddeaff");
  if(rootContainer!=null)rootContainer.setBackgroundColor(bgColor);
  if(web!=null)web.setBackgroundColor(bgColor);
  getWindow().setBackgroundDrawable(new ColorDrawable(bgColor));
  if(Build.VERSION.SDK_INT<35){
   getWindow().setStatusBarColor(bgColor);
   getWindow().setNavigationBarColor(Build.VERSION.SDK_INT>=26?bgColor:Color.BLACK);
  }
  if(Build.VERSION.SDK_INT>=29)getWindow().setNavigationBarContrastEnforced(false);
  View decor=web!=null?web:getWindow().getDecorView();
  WindowInsetsControllerCompat bars=WindowCompat.getInsetsController(getWindow(),decor);
  if(bars!=null){
   bars.setAppearanceLightStatusBars(!dark);
   if(Build.VERSION.SDK_INT>=26)bars.setAppearanceLightNavigationBars(!dark);
  }
 }

 @SuppressLint("SetJavaScriptEnabled")
 private WebView createConfiguredWebView(boolean clearHttpCache,boolean dark){
  WebView w=new WebView(this);
  w.setBackgroundColor(Color.parseColor(dark?"#0b1530":"#ddeaff"));
  w.setOverScrollMode(View.OVER_SCROLL_NEVER);
  w.setVerticalScrollBarEnabled(false);
  w.setHorizontalScrollBarEnabled(false);
  WebSettings settings=w.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setDatabaseEnabled(true);
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(true);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  settings.setSupportZoom(true);
  if(clearHttpCache)w.clearCache(true);
  w.addJavascriptInterface(new Bridge(),"NativeAndroid");
  w.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    if("appassets.androidplatform.net".equals(r.getUrl().getHost())){
     WebResourceResponse res=assetLoader.shouldInterceptRequest(r.getUrl());
     if(res!=null){
      Map<String,String> headers=res.getResponseHeaders()!=null?new HashMap<>(res.getResponseHeaders()):new HashMap<>();
      headers.put("Cache-Control","no-store, no-cache, must-revalidate");
      headers.put("Pragma","no-cache");
      res.setResponseHeaders(headers);
     }
     return res;
    }
    return null;
   }
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
    Uri u=r.getUrl();
    String scheme=u.getScheme();
    if("https".equals(scheme)&&"appassets.androidplatform.net".equals(u.getHost()))return false;
    if("https".equals(scheme)||"mailto".equals(scheme)||"tel".equals(scheme))try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
    return true;
   }
   @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError err){
    if(r.isForMainFrame()){
     String html="<!doctype html><html><body style='margin:0;padding:32px;font-family:sans-serif;background:"+(resolveDarkTheme(getResources().getConfiguration())?"#0b1530;color:#f1f6ff":"#ddeaff;color:#112245")+"'><h2>TYMVERA could not load</h2><p>Tap Retry to reload your planner.</p><button onclick=\"location.replace('"+startUrl+"')\" style='padding:12px 20px;border:0;border-radius:10px;background:#2952cf;color:#fff;font-size:15px'>Retry</button></body></html>";
     v.loadDataWithBaseURL("https://appassets.androidplatform.net/assets/",html,"text/html","UTF-8",null);
     triggerNativeFallbackUpdatePrompt();
    }
   }
   @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
    if(v!=web||isFinishing()||isDestroyed())return true;
    runOnUiThread(()->{
     if(isFinishing()||isDestroyed())return;
     if(rootContainer!=null&&web!=null){
      rootContainer.removeView(web);
      web.removeJavascriptInterface("NativeAndroid");
      web.destroy();
      web=createConfiguredWebView(true,resolveDarkTheme(getResources().getConfiguration()));
      rootContainer.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
      web.loadUrl(startUrl);
     }
    });
    return true;
   }
  });
  w.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(fileResult!=null)fileResult.onReceiveValue(null);
    fileResult=cb;
    try{
     startActivityForResult(params.createIntent(),41);
     return true;
    }catch(Exception e){
     try{
      Intent fallback=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
      if(params!=null&&params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE)fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
      startActivityForResult(fallback,41);
      return true;
     }catch(Exception e2){
      fileResult=null;
      return false;
     }
    }
   }
  });
  w.setDownloadListener((url,agent,disposition,mime,length)->{
   if(url.startsWith("blob:")||url.startsWith("data:")){
    w.evaluateJavascript("fetch("+JSONObject.quote(url)+").then(r=>r.text()).then(text=>NativeAndroid.request('export','export',JSON.stringify({text})))",null);
   }
  });
  return w;
 }

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
  if(Build.VERSION.SDK_INT>=28){
   WindowManager.LayoutParams lp=getWindow().getAttributes();
   lp.layoutInDisplayCutoutMode=Build.VERSION.SDK_INT>=30?WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS:WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
   getWindow().setAttributes(lp);
  }
  getOnBackPressedDispatcher().addCallback(this,new androidx.activity.OnBackPressedCallback(true){
   @Override public void handleOnBackPressed(){handlePlannerBack();}
  });
  WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
  assetLoader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  String reminderDate=getIntent().getStringExtra("reminderDate");
  startUrl="https://appassets.androidplatform.net/assets/index.html"+(reminderDate!=null&&reminderDate.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")?"?date="+reminderDate:"");
  SharedPreferences prefs=ReminderStore.prefs(this);
  boolean upgraded=prefs.getInt("last_web_version",0)!=BuildConfig.VERSION_CODE;
  if(upgraded)prefs.edit().putInt("last_web_version",BuildConfig.VERSION_CODE).apply();
  boolean dark=resolveDarkTheme(getResources().getConfiguration());
  rootContainer=new FrameLayout(this);
  web=createConfiguredWebView(upgraded,dark);
  rootContainer.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
  setContentView(rootContainer);
  applyAppearance(dark);
  ViewCompat.setOnApplyWindowInsetsListener(rootContainer,(v,insets)->{
   androidx.core.graphics.Insets bars=insets.getInsets(WindowInsetsCompat.Type.systemBars()|WindowInsetsCompat.Type.displayCutout()|WindowInsetsCompat.Type.ime());
   v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
   return WindowInsetsCompat.CONSUMED;
  });
  web.loadUrl(startUrl);
  io.execute(()->ReminderStore.channel(this));
  updates.execute(()->{try{AppUpdater.check(MainActivity.this,false);}catch(Exception ignored){}});
  updateHandler.postDelayed(this::checkWebRenderFallback,4500);
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED&&!prefs.getBoolean("askedPermission",false)){
   prefs.edit().putBoolean("askedPermission",true).apply();
   requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);
  }
 }

 @Override protected void onNewIntent(Intent intent){
  super.onNewIntent(intent);
  setIntent(intent);
  String reminderDate=intent.getStringExtra("reminderDate");
  if(web!=null&&reminderDate!=null&&reminderDate.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")){
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('native-navigate',{detail:{date:"+JSONObject.quote(reminderDate)+"}}))",null);
  }
 }

 @Override public void onConfigurationChanged(Configuration newConfig){
  super.onConfigurationChanged(newConfig);
  if(!ReminderStore.prefs(this).contains("ui_dark"))applyAppearance(resolveDarkTheme(newConfig));
 }

 private FirebaseAuth ensureAuth(){
  if(auth==null){
   if(FirebaseApp.getApps(this).isEmpty())FirebaseApp.initializeApp(this,new FirebaseOptions.Builder().setApiKey("AIzaSyC_fiKeJGed5_A9969n2nIXD2Jxl0LfH2k").setApplicationId("1:376961059569:android:4651fd16adf8a4daa57750").setProjectId("mission-plustwo").build());
   auth=FirebaseAuth.getInstance();
  }
  return auth;
 }
 void reply(String id,Object value,String error){runOnUiThread(()->{if(isFinishing()||web==null)return;try{JSONObject result=new JSONObject().put("ok",error==null);if(error==null)result.put("value",value==null?JSONObject.NULL:value);else result.put("error",error);web.evaluateJavascript("window.__tymveraNativeResult&&window.__tymveraNativeResult("+JSONObject.quote(id)+","+result.toString()+")",null);}catch(Exception ignored){}});}
 private String exportText;
 private final Handler updateHandler=new Handler(Looper.getMainLooper());private boolean updatePolling=false,openingInstaller=false,fallbackDialogShown=false;
 private void checkWebRenderFallback(){
  if(isFinishing()||isDestroyed()||web==null||fallbackDialogShown)return;
  web.evaluateJavascript("(function(){var r=document.getElementById('root');if(!r||!r.children.length)return 'empty';var t=(r.innerText||'');return t.indexOf('TYMVERA could not render')>=0?'error':'ok';})()",val->{
   if(isFinishing()||isDestroyed())return;
   if(!"\"ok\"".equals(val))triggerNativeFallbackUpdatePrompt();
  });
 }
 private void triggerNativeFallbackUpdatePrompt(){
  if(fallbackDialogShown||isFinishing()||isDestroyed())return;
  updates.execute(()->{
   try{
    JSONObject state=AppUpdater.status(MainActivity.this);
    if(!state.optBoolean("available",false))state=AppUpdater.check(MainActivity.this,true);
    if(!state.optBoolean("available",false))return;
    final String version=state.optString("version","");
    final String stage=state.optString("state","idle");
    runOnUiThread(()->{
     if(fallbackDialogShown||isFinishing()||isDestroyed())return;
     fallbackDialogShown=true;
     if("ready".equals(stage)||"permission".equals(stage)){installDownloadedUpdate(null);return;}
     new androidx.appcompat.app.AlertDialog.Builder(MainActivity.this)
      .setTitle("TYMVERA "+version+" available")
      .setMessage("A newer version is ready to download and install inside TYMVERA.")
      .setPositiveButton("Update now",(d,w)->updates.execute(()->{
       try{AppUpdater.start(MainActivity.this);runOnUiThread(()->watchUpdate());}catch(Exception ignored){}
      }))
      .setNegativeButton("Not now",null)
      .show();
    });
   }catch(Exception ignored){}
  });
 }
 private void watchUpdate(){if(updatePolling||isFinishing())return;updatePolling=true;pollUpdate();}
 private void pollUpdate(){
  if(isFinishing()||isDestroyed()){updatePolling=false;return;}
  updates.execute(()->{try{JSONObject state=AppUpdater.status(this);runOnUiThread(()->{
   if(isFinishing()||isDestroyed()){updatePolling=false;return;}
   String stage=state.optString("state");boolean requested=AppUpdater.prefs(this).getBoolean("requested",false);
   if("ready".equals(stage)&&requested&&getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)&&hasWindowFocus()){updatePolling=false;installDownloadedUpdate(null);}
   else if(requested&&(stage.equals("downloading")||stage.equals("verifying")||stage.equals("ready")))updateHandler.postDelayed(this::pollUpdate,1000);
   else updatePolling=false;
  });}catch(Exception e){runOnUiThread(()->updatePolling=false);}});
 }
 private void installDownloadedUpdate(String requestId){
  if(openingInstaller){if(requestId!=null)reply(requestId,true,null);return;}
  openingInstaller=true;
  updates.execute(()->{try{Intent installer=AppUpdater.prepareInstaller(this);runOnUiThread(()->{
   openingInstaller=false;if(isFinishing()||isDestroyed())return;
   if(!getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)){if(requestId!=null)reply(requestId,null,"Return to TYMVERA to install the update.");return;}
   try{startActivity(installer);AppUpdater.installerLaunched(this);if(requestId!=null)reply(requestId,true,null);}
   catch(Exception e){
    if(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES.equals(installer.getAction())){
     try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));AppUpdater.installerLaunched(this);if(requestId!=null)reply(requestId,true,null);return;}catch(Exception ignored){}
    }
    if(requestId!=null)reply(requestId,null,"Android could not open the update installer. Try again.");
   }
  });}catch(Exception e){runOnUiThread(()->openingInstaller=false);if(requestId!=null)reply(requestId,null,e.getMessage());}});
 }
 private void openAppDetails(){
  try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(Exception ignored){}
 }
 private class Bridge {
  @JavascriptInterface public void request(String id,String method,String json){if(json.length()>2*1024*1024){reply(id,null,"The plan is too large.");return;}runOnUiThread(()->{try{JSONObject data=new JSONObject(json);
   switch(method){
    case "checkUpdates":updates.execute(()->{try{reply(id,AppUpdater.check(MainActivity.this,data.optBoolean("force")),null);}catch(Exception e){reply(id,null,"Could not check for updates. Check your connection and retry.");}});break;
    case "updateStatus":updates.execute(()->{try{reply(id,AppUpdater.status(MainActivity.this),null);}catch(Exception e){reply(id,null,"Could not read update status. Retry.");}});break;
    case "startUpdate":updates.execute(()->{try{JSONObject status=AppUpdater.start(MainActivity.this);reply(id,status,null);runOnUiThread(()->watchUpdate());}catch(Exception e){reply(id,null,e.getMessage());}});break;
    case "installUpdate":installDownloadedUpdate(id);break;
    case "signIn":signIn(id);break;
    case "signOut":ensureAuth().signOut();ReminderStore.prefs(MainActivity.this).edit().putBoolean("enabled",false).apply();ReminderStore.schedule(MainActivity.this);reply(id,true,null);break;
    case "appearance":boolean dark=data.optBoolean("dark");ReminderStore.prefs(MainActivity.this).edit().putBoolean("ui_dark",dark).apply();applyAppearance(dark);reply(id,true,null);break;
    case "batterySettings":if(Build.VERSION.SDK_INT>=23){try{startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));}catch(Exception ignored){openAppDetails();}}reply(id,true,null);break;
    case "testReminder":ReminderStore.test(MainActivity.this);reply(id,true,null);break;
    case "status":reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "saveReminders":JSONObject plan=data.getJSONObject("plan");io.execute(()->{ReminderStore.save(MainActivity.this,plan);try{reply(id,ReminderStore.status(MainActivity.this),null);}catch(Exception e){reply(id,null,"Unable to read reminder status");}});break;
    case "enableReminders":ReminderStore.prefs(MainActivity.this).edit().putBoolean("enabled",true).apply();if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "setReminderStarts":ReminderStore.prefs(MainActivity.this).edit().putBoolean("includeStarts",data.getBoolean("enabled")).apply();ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "disableReminders":ReminderStore.prefs(MainActivity.this).edit().putBoolean("enabled",false).apply();ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "alarmSettings":if(Build.VERSION.SDK_INT>=31){try{startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));}catch(Exception ignored){openAppDetails();}}reply(id,true,null);break;
    case "notificationSettings":try{Intent ni=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);if(Build.VERSION.SDK_INT>=26)ni.putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName());else ni.putExtra("app_package",getPackageName()).putExtra("app_uid",getApplicationInfo().uid);startActivity(ni);}catch(Exception ignored){openAppDetails();}reply(id,true,null);break;
    case "export":exportText=data.getString("text");Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,"TYMVERA-backup.json");try{startActivityForResult(save,43);reply(id,true,null);}catch(Exception e){exportText=null;reply(id,null,"No file manager is available to save the backup.");}break;
    default:reply(id,null,"Unknown Android action");
   }
  }catch(Exception error){reply(id,null,"Android could not complete the action. Reopen the app and retry.");}});}
 }
 private void signIn(String id){
  GetSignInWithGoogleOption option=new GetSignInWithGoogleOption.Builder("376961059569-i02u6s80j3inilhg5l3i25ct8lgcn6k2.apps.googleusercontent.com").build();
  GetCredentialRequest request=new GetCredentialRequest.Builder().addCredentialOption(option).build();
  CredentialManager.create(this).getCredentialAsync(this,request,new CancellationSignal(),androidx.core.content.ContextCompat.getMainExecutor(this),new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
   @Override public void onResult(GetCredentialResponse result){try{GoogleIdTokenCredential credential=GoogleIdTokenCredential.createFrom(result.getCredential().getData());String token=credential.getIdToken();ensureAuth().signInWithCredential(GoogleAuthProvider.getCredential(token,null)).addOnCompleteListener(task->{if(task.isSuccessful())try{reply(id,new JSONObject().put("idToken",token),null);}catch(Exception e){reply(id,null,"Sign-in response failed");}else reply(id,null,"Google account could not be connected to Firebase. Try again.");});}catch(Exception error){reply(id,null,"No Google credential was returned. Choose a Google account and try again.");}}
   @Override public void onError(GetCredentialException error){android.util.Log.w("TYMVERAAuth","Credential provider failed ("+error.getClass().getSimpleName()+"): "+error.getMessage());String msg=error instanceof GetCredentialCancellationException?"Google sign-in was cancelled.":error instanceof NoCredentialException?"No Google account is available on this device. Add a Google account in Android Settings and retry.":"Google sign-in was unavailable. Check that this phone has a Google account, Google Play Services, and an internet connection, then retry.";reply(id,null,msg);}
  });
 }
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==41&&fileResult!=null){
   Uri[] uris=WebChromeClient.FileChooserParams.parseResult(result,data);
   if(result==RESULT_OK&&uris==null&&data!=null){
    if(data.getData()!=null)uris=new Uri[]{data.getData()};
    else if(data.getClipData()!=null&&data.getClipData().getItemCount()>0){
     int count=data.getClipData().getItemCount();
     uris=new Uri[count];
     for(int i=0;i<count;i++)uris[i]=data.getClipData().getItemAt(i).getUri();
    }
   }
   fileResult.onReceiveValue(uris);
   fileResult=null;
  }
  if(request==43){
   String payload=exportText;
   exportText=null;
   if(result==RESULT_OK&&data!=null&&data.getData()!=null&&payload!=null){
    Uri target=data.getData();
    io.execute(()->{
     try(OutputStream out=getContentResolver().openOutputStream(target)){if(out!=null)out.write(payload.getBytes(StandardCharsets.UTF_8));}
     catch(Exception e){runOnUiThread(()->{if(!isFinishing()&&!isDestroyed())new androidx.appcompat.app.AlertDialog.Builder(this).setMessage("Backup could not be saved. Try again.").setPositiveButton("OK",null).show();});}
    });
   }
  }
 }
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){super.onRequestPermissionsResult(request,permissions,results);io.execute(()->ReminderStore.schedule(this));if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('native-resume'))",null);}
 @Override protected void onResume(){super.onResume();io.execute(()->ReminderStore.schedule(this));if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('native-resume'))",null);if(AppUpdater.prefs(this).getBoolean("pendingInstall",false)&&AppUpdater.installAllowed(this)&&AppUpdater.readyFile(this).isFile())installDownloadedUpdate(null);else if(AppUpdater.prefs(this).getBoolean("requested",false))watchUpdate();}
 private void handlePlannerBack(){
  if(web==null){moveTaskToBack(true);return;}
  web.evaluateJavascript("typeof window.__tymveraHandleBack==='function'&&window.__tymveraHandleBack()",handled->{
   if(isFinishing()||web==null||"true".equals(handled))return;
   if(web.canGoBack())web.goBack();else moveTaskToBack(true);
  });
 }
 @Override protected void onDestroy(){updateHandler.removeCallbacksAndMessages(null);if(fileResult!=null)fileResult.onReceiveValue(null);if(web!=null){web.removeJavascriptInterface("NativeAndroid");web.destroy();web=null;}io.shutdown();updates.shutdown();super.onDestroy();}
}
