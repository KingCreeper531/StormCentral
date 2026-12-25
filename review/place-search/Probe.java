package io.github.kingcreeper531.stormcentral;
import org.json.*; import java.util.*;
public class Probe {
  static String spot(double a,double b){return String.format(Locale.US,"%.3f,%.3f",a,b);}
  public static void main(String[] x) throws Exception {
    long now=System.currentTimeMillis();
    JSONObject told=new JSONObject().put("E@current",now+36000000L), levels=new JSONObject().put("E@current",0), spots=new JSONObject().put("E@current",spot(35.2201,-97.4470));
    Map<String,double[]> w=new HashMap<>(); w.put("home",new double[]{35.2201,-97.4351});
    WarningRules.takeOver(told,levels,spots,"home",35.2201,-97.4351,Collections.singleton("current"),w);
    System.out.println("H: Home, 1.1 km off and never warned, counts as told: "+told.has("E@home"));
    double lat=35.22247; double saved=Math.round(lat*1e4)/1e4;
    told=new JSONObject().put("E@current",now+36000000L); levels=new JSONObject().put("E@current",0); spots=new JSONObject().put("E@current",spot(lat,-97.4392));
    w.put("home",new double[]{saved,-97.4392});
    WarningRules.takeOver(told,levels,spots,"home",saved,-97.4392,Collections.singleton("current"),w);
    String here=spot(saved,-97.4392);
    System.out.println("A: spot told "+spots.optString("E@home")+", Home's own "+here+", left alone as another's: "+WarningRules.isAnothers(spots,"E","home",here));
    int o=0,n=1000000; Random r=new Random(1); for(int i=0;i<n;i++){double a=25+r.nextDouble()*24,b=-125+r.nextDouble()*58; if(!spot(a,b).equals(spot(Math.round(a*1e4)/1e4,Math.round(b*1e4)/1e4)))o++;}
    System.out.println("Java: saved copy of a GPS fix gets another spot: "+100.0*o/n+"%");
  }
}
