package app.web.tymvera.twa;
import android.annotation.SuppressLint;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.view.*;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.*;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.WebViewAssetLoader;
import com.google.android.libraries.identity.googleid.*;
import com.google.firebase.*;
import com.google.firebase.auth.*;
import org.json.*;
import java.util.concurrent.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {
 private WebView web;private FirebaseAuth auth;private ValueCallback<Uri[]> fileResult;private final ExecutorService io=Executors.newSingleThreadExecutor(),updates=Executors.newSingleThreadExecutor();
 @SuppressLint("SetJavaScriptEnabled") @Override public void onCreate(Bundle state){
  super.onCreate(state);
  WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
  if(Build.VERSION.SDK_INT>=28){WindowManager.LayoutParams lp=getWindow().getAttributes();lp.layoutInDisplayCutoutMode=Build.VERSION.SDK_INT>=30?WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS:WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;getWindow().setAttributes(lp);}
  getOnBackPressedDispatcher().addCallback(this,new androidx.activity.OnBackPressedCallback(true){
   @Override public void handleOnBackPressed(){handlePlannerBack();}
  });
  web=new WebView(this);
  boolean systemDark=(getResources().getConfiguration().uiMode&android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
  boolean dark=ReminderStore.prefs(this).contains("ui_dark")?ReminderStore.prefs(this).getBoolean("ui_dark",systemDark):systemDark;
  web.setBackgroundColor(android.graphics.Color.parseColor(dark?"#181b19":"#f8f9f5"));
  WindowInsetsControllerCompat initialBars=WindowCompat.getInsetsController(getWindow(),web);
  if(initialBars!=null){initialBars.setAppearanceLightStatusBars(!dark);initialBars.setAppearanceLightNavigationBars(!dark);}
  web.setOverScrollMode(View.OVER_SCROLL_NEVER);web.setVerticalScrollBarEnabled(false);web.setHorizontalScrollBarEnabled(false);
  setContentView(web);WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
  ViewCompat.setOnApplyWindowInsetsListener(web,(v,insets)->{androidx.core.graphics.Insets bars=insets.getInsets(WindowInsetsCompat.Type.systemBars()|WindowInsetsCompat.Type.displayCutout()|WindowInsetsCompat.Type.ime());v.setPadding(bars.left,bars.top,bars.right,bars.bottom);return WindowInsetsCompat.CONSUMED;});
  web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(true);web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);web.getSettings().setSupportZoom(true);
  WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  web.addJavascriptInterface(new Bridge(),"NativeAndroid");
  web.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){if("appassets.androidplatform.net".equals(r.getUrl().getHost()))return loader.shouldInterceptRequest(r.getUrl());return null;}
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){Uri u=r.getUrl();if("https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost()))return false;if("https".equals(u.getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}return true;}
  });
  web.setWebChromeClient(new WebChromeClient(){@Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){if(fileResult!=null)fileResult.onReceiveValue(null);fileResult=cb;try{startActivityForResult(params.createIntent(),41);return true;}catch(Exception e){fileResult=null;return false;}}});
  web.setDownloadListener((url,agent,disposition,mime,length)->{if(url.startsWith("blob:"))web.evaluateJavascript("fetch("+JSONObject.quote(url)+").then(r=>r.text()).then(text=>NativeAndroid.request('export','export',JSON.stringify({text})))",null);});
  String reminderDate=getIntent().getStringExtra("reminderDate");web.loadUrl("https://appassets.androidplatform.net/assets/index.html"+(reminderDate!=null&&reminderDate.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")?"?date="+reminderDate:""));
  io.execute(()->ReminderStore.channel(this));
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED&&!ReminderStore.prefs(this).getBoolean("askedPermission",false)){
   ReminderStore.prefs(this).edit().putBoolean("askedPermission",true).apply();
   requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);
  }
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
 private final Handler updateHandler=new Handler(Looper.getMainLooper());private boolean updatePolling=false,openingInstaller=false;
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
   catch(Exception e){if(requestId!=null)reply(requestId,null,"Android could not open the update installer. Try again.");}
  });}catch(Exception e){runOnUiThread(()->openingInstaller=false);if(requestId!=null)reply(requestId,null,e.getMessage());}});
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
    case "appearance":boolean dark=data.optBoolean("dark");ReminderStore.prefs(MainActivity.this).edit().putBoolean("ui_dark",dark).apply();web.setBackgroundColor(android.graphics.Color.parseColor(dark?"#181b19":"#f8f9f5"));WindowInsetsControllerCompat bars=WindowCompat.getInsetsController(getWindow(),web);if(bars!=null){bars.setAppearanceLightStatusBars(!dark);bars.setAppearanceLightNavigationBars(!dark);}reply(id,true,null);break;
    case "batterySettings":if(Build.VERSION.SDK_INT>=23){try{startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));}catch(Exception ignored){try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(Exception ignored2){}}}reply(id,true,null);break;
    case "testReminder":ReminderStore.test(MainActivity.this);reply(id,true,null);break;
    case "status":reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "saveReminders":JSONObject plan=data.getJSONObject("plan");io.execute(()->{ReminderStore.save(MainActivity.this,plan);try{reply(id,ReminderStore.status(MainActivity.this),null);}catch(Exception e){reply(id,null,"Unable to read reminder status");}});break;
    case "enableReminders":ReminderStore.prefs(MainActivity.this).edit().putBoolean("enabled",true).apply();if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "setReminderStarts":ReminderStore.prefs(MainActivity.this).edit().putBoolean("includeStarts",data.getBoolean("enabled")).apply();ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "disableReminders":ReminderStore.prefs(MainActivity.this).edit().putBoolean("enabled",false).apply();ReminderStore.schedule(MainActivity.this);reply(id,ReminderStore.status(MainActivity.this),null);break;
    case "alarmSettings":if(Build.VERSION.SDK_INT>=31)startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));reply(id,true,null);break;
    case "notificationSettings":startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));reply(id,true,null);break;
    case "export":exportText=data.getString("text");Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,"TYMVERA-backup.json");startActivityForResult(save,43);reply(id,true,null);break;
    default:reply(id,null,"Unknown Android action");
   }
  }catch(Exception error){reply(id,null,"Android could not complete the action. Reopen the app and retry.");}});}
 }
 private void signIn(String id){
  GetSignInWithGoogleOption option=new GetSignInWithGoogleOption.Builder("376961059569-i02u6s80j3inilhg5l3i25ct8lgcn6k2.apps.googleusercontent.com").build();
  GetCredentialRequest request=new GetCredentialRequest.Builder().addCredentialOption(option).build();
  CredentialManager.create(this).getCredentialAsync(this,request,new CancellationSignal(),androidx.core.content.ContextCompat.getMainExecutor(this),new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
   @Override public void onResult(GetCredentialResponse result){try{GoogleIdTokenCredential credential=GoogleIdTokenCredential.createFrom(result.getCredential().getData());String token=credential.getIdToken();ensureAuth().signInWithCredential(GoogleAuthProvider.getCredential(token,null)).addOnCompleteListener(task->{if(task.isSuccessful())try{reply(id,new JSONObject().put("idToken",token),null);}catch(Exception e){reply(id,null,"Sign-in response failed");}else reply(id,null,"Google account could not be connected to Firebase. Try again.");});}catch(Exception error){reply(id,null,"No Google credential was returned. Choose a Google account and try again.");}}
   @Override public void onError(GetCredentialException error){android.util.Log.w("TYMVERAAuth","Credential provider failed ("+error.getType()+"): "+error.getMessage());reply(id,null,"Google sign-in was cancelled or unavailable. Check that this phone has a Google account, Google Play Services, and an internet connection, then retry.");}
  });
 }
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==41&&fileResult!=null){fileResult.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));fileResult=null;}if(request==43&&result==RESULT_OK&&data!=null&&data.getData()!=null&&exportText!=null){try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out!=null)out.write(exportText.getBytes(StandardCharsets.UTF_8));}catch(Exception e){new androidx.appcompat.app.AlertDialog.Builder(this).setMessage("Backup could not be saved. Try again.").setPositiveButton("OK",null).show();}exportText=null;}}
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
