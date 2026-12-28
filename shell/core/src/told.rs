//! What was told while the page was put away, between its storage and the watcher (src/native/desktop/watch.ts).
use std::collections::HashMap;

/// The part of the page's storage that is about warnings, as a list of pairs. In the same instant the page can't tell of
/// anything any more: what it told is in the storage by then (alerting/engine notes each at once), and what it would tell now is
/// the watcher's to tell. `STAYS` gives it back.
pub const READ: &str = r#"(()=>{try{const all=JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("stormcentral:alerts:")));const own=window.Notification;window.__stormStays=()=>{window.Notification=own;delete window.__stormStays};window.Notification=class{static permission="denied";static requestPermission(){return Promise.resolve("denied")}constructor(){throw new Error("the app tells now")}};return all}catch{return ""}})()"#;
pub const STAYS: &str = "window.__stormStays?.()";

/// A page in a window that's hidden or minimized isn't told so by the web view, and would draw its map for nobody. This tells
/// it, as a browser does, and only one whose checks don't lean on being seen: those leave the note that the watcher goes by.
pub fn seen(is: bool) -> String {
    format!(
        r#"(()=>{{if(localStorage.getItem("stormcentral:alerts:watching")==null||(Object.getOwnPropertyDescriptor(document,"hidden")===undefined)==={is})return;{}document.dispatchEvent(new Event("visibilitychange"))}})()"#,
        if is { "delete document.hidden;delete document.visibilityState;" } else { r#"Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"hidden"});"# },
    )
}

/// The answer to it: a text that is JSON (as a web view gives it, once more as JSON). `None` when the page couldn't say.
pub fn read(answer: &str) -> Option<HashMap<String, String>> {
    let text = serde_json::from_str::<String>(answer).unwrap_or(answer.into());
    Some(serde_json::from_str::<Vec<(String, String)>>(&text).ok()?.into_iter().collect())
}

/// Puts it into the page's storage before the page's own code runs. `once` is a word for this one time: a page that's loaded
/// again in the same window has written its own since.
pub fn script(origin: &str, kept: &HashMap<String, Option<String>>, once: &str) -> Option<String> {
    if kept.is_empty() { return None; }
    let say = |v: &str| serde_json::to_string(v).ok();
    Some(format!(
        r#"(()=>{{if(window.top!==window||location.origin!=={})return;
try{{const once="stormcentral:told";if(sessionStorage.getItem(once)==={once})return;sessionStorage.setItem(once,{once})}}catch{{return}}
for(const[k,v]of Object.entries({}))try{{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}}catch{{}}}})();"#,
        say(origin)?, serde_json::to_string(kept).ok()?, once = say(once)?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_the_page_says() {
        let pairs = r#"[["stormcentral:alerts:v1","{\"a\":1}"]]"#;
        let as_given = serde_json::to_string(pairs).unwrap();
        for a in [pairs, &as_given] {
            assert_eq!(read(a).unwrap()["stormcentral:alerts:v1"], r#"{"a":1}"#);
        }
        assert!(read("null").is_none() && read(r#""""#).is_none());
    }

    #[test]
    fn puts_back_only_what_there_is() {
        assert!(script("https://a.b", &HashMap::new(), "x").is_none());
        let s = script("https://a.b", &HashMap::from([("k".into(), Some("</script>\"".into())), ("gone".into(), None)]), "x").unwrap();
        assert!(s.contains(r#"location.origin!=="https://a.b""#) && s.contains(r#""gone":null"#) && s.contains(r#"</script>\""#));
    }
}
