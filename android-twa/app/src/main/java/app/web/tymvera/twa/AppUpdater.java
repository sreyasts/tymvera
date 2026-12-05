package app.web.tymvera.twa;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** GitHub release discovery and browser handoff for Android updates. */
final class AppUpdater {
 private static final String API="https://api.github.com/repos/sreyasts/tymvera/releases?per_page=20";
 private static final String RELEASE_URL_PREFIX="https://github.com/sreyasts/tymvera/releases/";
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("app_updates",0);}
 private static JSONObject candidate(Context c)throws JSONException{return new JSONObject(prefs(c).getString("candidate","{}"));}
 static JSONObject check(Context c,boolean force)throws Exception{
  long elapsed=System.currentTimeMillis()-prefs(c).getLong("checked",0);
  if(!force&&elapsed>=0&&elapsed<15*60*1000L)return status(c);
  HttpURLConnection connection=(HttpURLConnection)new URL(API).openConnection();
  connection.setConnectTimeout(8000);connection.setReadTimeout(8000);connection.setInstanceFollowRedirects(false);
  connection.setRequestProperty("Accept","application/vnd.github+json");connection.setRequestProperty("User-Agent","TYMVERA/"+BuildConfig.VERSION_NAME);
  try{
   if(connection.getResponseCode()!=200)throw new IOException("Updates are temporarily unavailable. Try again later.");
   ByteArrayOutputStream body=new ByteArrayOutputStream();byte[] buffer=new byte[8192];
   try(InputStream input=connection.getInputStream()){int count;while((count=input.read(buffer))!=-1){if(body.size()+count>2*1024*1024)throw new IOException("Update response was too large.");body.write(buffer,0,count);}}
   JSONObject latest=UpdatePolicy.latest(new JSONArray(body.toString("UTF-8")),BuildConfig.VERSION_NAME);
   SharedPreferences.Editor edit=prefs(c).edit().putLong("checked",System.currentTimeMillis()).remove("checkError");
   if(latest!=null)edit.putString("candidate",latest.toString());else edit.remove("candidate");
   edit.apply();return status(c);
  }catch(Exception e){prefs(c).edit().putString("checkError","Could not check for updates. Check your connection and retry.").apply();throw e;}finally{connection.disconnect();}
 }
 static JSONObject status(Context c)throws Exception{
  SharedPreferences p=prefs(c);JSONObject latest=candidate(c);
  boolean available=latest.has("version")&&UpdatePolicy.compare(latest.getString("version"),BuildConfig.VERSION_NAME)>0;
  if(!available&&latest.length()>0)p.edit().remove("candidate").apply();
  return new JSONObject().put("installedVersion",BuildConfig.VERSION_NAME).put("installedCode",BuildConfig.VERSION_CODE)
   .put("available",available).put("version",available?latest.optString("version"):"").put("url",available?latest.optString("url"):"").put("state","idle")
   .put("error",p.getString("checkError","")).put("checkedAt",p.getLong("checked",0));
 }
 static Intent openReleaseIntent(Context c)throws Exception{
  JSONObject selected=candidate(c);
  if(!selected.has("version")||UpdatePolicy.compare(selected.getString("version"),BuildConfig.VERSION_NAME)<=0)throw new IOException("No newer update is available.");
  String url=selected.optString("url","");
  if(!url.startsWith(RELEASE_URL_PREFIX))throw new IOException("Invalid release URL.");
  return new Intent(Intent.ACTION_VIEW,Uri.parse(url));
 }
}
