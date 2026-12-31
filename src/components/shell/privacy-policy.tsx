"use client";

import { DRIVES } from "@/lib/drive/setting";
import { OWN_STANDS_IN } from "@/lib/own-forecast";
import { useT } from "@/lib/i18n/use-t";
import { PUSH_OFFERED } from "@/lib/platform";
import { PAGE_TITLE } from "../ui/section";
import { SECTION_TITLE } from "../ui/section-title";

const EFFECTIVE = Date.UTC(2026, 11, 31);
/** Where privacy questions and requests go (reports on the website can become public, so not for personal requests). */
const CONTACT_EMAIL = "stormcentralwxofficial@gmail.com";

const P = "text-[0.9375rem] leading-6 text-ink-2";
const UL = "list-disc space-y-1.5 pl-5 text-[0.9375rem] leading-6 text-ink-2 marker:text-ink-3";
const A = "text-accent underline underline-offset-2";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-line pt-5">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
    </section>
  );
}

/** The privacy policy in plain words, in the person's language. */
export function PrivacyPolicy({ google, passkeys }: { /** This server signs people in with Google. */ google: boolean; /** And with a face, finger or PIN. */ passkeys: boolean }) {
  const t = useT();
  const issues = "https://www.stormcentralwx.com/code/reports/";
  // The marked word and the links sit inside translated sentences.
  const [seenBy, seenByWhom = ""] = t("When you post to the Spotter Network, the following is {public} and visible to anyone using Storm Central:").split(
    "{public}",
  );
  const [write = "", orReports = "", notPersonal = ""] = t(
    "Email questions or requests about privacy, including access, correction and deletion requests, to {email}. General questions, ideas and mistakes can also go on our website's Reports page, {link}. What is let through there is public, so don't include personal information.",
  ).split(/\{email\}|\{link\}/);
  return (
    <article className="page-section space-y-6 pt-0 break-words">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("Privacy policy")}</h1>
        <p className="note">{t("Effective {date}", { date: new Intl.DateTimeFormat(t.locale, { dateStyle: "long", timeZone: "UTC" }).format(EFFECTIVE) })}</p>
        <p className={P}>
          {t(
            "Storm Central is a free, open-source weather app for the web, Windows, Mac, Linux and Android. This policy explains what information Storm Central handles, why, and the control you have over it. The short version: Storm Central has no ads, no analytics and no tracking, and it doesn't sell or share your information.",
          )}
        </p>
      </header>

      <Section title={t("Information that stays on your device")}>
        <p className={P}>{t("Most of what you do in Storm Central never leaves your device, including:")}</p>
        <ul className={UL}>
          <li>{t("Your settings and preferences, such as theme, units, layout, widget style and chosen forecast source.")}</li>
          <li>{t("Your saved places, the last places you looked up, and custom alerts.")}</li>
          <li>{t("Your Google Weather API key, if you add one. It is stored only on your device and sent only to Google.")}</li>
          <li>
            {t(
              "Your location. When you allow it, Storm Central uses your device's location to show local weather, warnings and widgets. It isn't stored on our servers unless you include it in a report you choose to post or share it as a storm chaser.",
            )}
          </li>
        </ul>
        <p className={P}>
          {t(
            "If you turn on settings sync, a copy of your settings, saved places and custom alerts is also kept on your account, so your other devices can use it. It stays until you remove it in Settings → Account or delete your account. Your Google key is never part of it.",
          )}
        </p>
        <p className={P}>
          {t("The Windows, Mac, Linux and Android apps use the same accounts as the web app, so accounts and reports made in them are kept on our servers, as described below.")}
        </p>
      </Section>

      <Section title={t("Information sent to weather data services")}>
        <p className={P}>
          {t(
            "To show weather, Storm Central requests data from public weather services and loads map, radar and camera images from map and data providers. These requests include the coordinates of the places you view and, like any internet request, your IP address. Storm Central doesn't send your name, account or other personal details with them. Each service handles requests under its own privacy policy. They are:",
          )}
        </p>
        <ul className={UL}>
          <li>
            {t(
              "Weather data: the U.S. National Weather Service and other NOAA services (Storm Prediction Center, National Hurricane Center, nowCOAST and the National Water Prediction Service), Open-Meteo (forecasts and air quality), the Iowa Environmental Mesonet (radar) and the U.S. Geological Survey (rivers and volcanoes). Marine conditions: NOAA's National Data Buoy Center (buoys) and Open-Meteo's marine forecast (waves).",
            )}
          </li>
          <li>
            {t(
              "Place search and the name of your location: our own server, from lists by GeoNames (CC BY 4.0), the U.S. Census Bureau and the U.S. Geological Survey. It gets what you type and roughly where you're looking (to about 30 miles), never your exact position. When it doesn't answer or doesn't know a place, Open-Meteo gets what you typed. When it can't give the name of your location, BigDataCloud gets it rounded to about half a mile.",
            )}
          </li>
          <li>
            {t(
              "A street address you type in Storm history goes to the Census Bureau, whose own map finds it: our server asks, so it doesn't see you. In an Android app without a server of ours, your phone asks it itself.",
            )}
          </li>
          <li>
            {t(
              "When you post a report without a town name, our server finds it from the report's position in the same lists. Only if those can't be read does it ask OpenStreetMap's Nominatim, which gets the position to about half a mile, but not who sent it.",
            )}
          </li>
          <li>
            {t(
              "Maps: Cloudflare (our own base map) and CARTO (the base map when ours is slow or doesn't have a place), NASA GIBS (satellite imagery), EOX (the cloud-free satellite map), the U.S. Geological Survey (the satellite map close in, over the US), Terrain Tiles on Amazon Web Services (terrain shading), and MapTiler if you add your own MapTiler key.",
            )}
          </li>
          <li>
            {t(
              "Flood zones, if you switch them on and zoom in: our server asks the Federal Emergency Management Agency (FEMA) for the squares of the map you look at, so FEMA doesn't see you. In an Android app without a server of ours, your phone asks FEMA itself.",
            )}
          </li>
          <li>
            {t("Live cameras and streams: public traffic, fire and river cameras from the agencies that run them, and storm chasers' YouTube live streams.")}
          </li>
        </ul>
        {PUSH_OFFERED && (
          <p className={P}>
            {t(
              "Warnings while the app is closed are off until you switch them on. Then our server keeps the address your browser's push service (Apple, Google, Mozilla or Microsoft) gave it, the keys to write to it, the squares of the map your places are in (each about 3.5 by 3 miles) and which kinds of warnings you want. It keeps no exact place, no name or account and no IP address with them. They are deleted when you switch this off, or after 60 days without contact, and are left out of backups. Your device compares each warning with your exact places itself; it asks the National Weather Service directly which county and zone they are in, and whether a warning that came late still goes on. The push service delivers the messages but can't read them. It does see when each one comes, and since warnings are public, it could guess from that roughly what area you want them for.",
            )}
          </p>
        )}
        <p className={P}>
          {t(
            "On Android, Storm Central checks for weather warnings in the background so it can notify you and update widgets. These checks run on your phone and contact the same weather services directly. For storm arrival times, nearby spotter reports and replies to your own reports they ask Storm Central's server, which uses the place only to answer.",
          )}
        </p>
        <p className={P}>
          {t(
            "If you choose Google as your forecast source, Storm Central sends the coordinates of the places you view to Google's Weather API using your own key, under Google's privacy policy.",
          )}
        </p>
      </Section>

      <Section title={t("Accounts and the Spotter Network")}>
        <p className={P}>{t("Creating an account is optional and only needed to post or interact with weather reports. If you create one, we store:")}</p>
        <ul className={UL}>
          <li>{t("Your username, display name, email address, and optional bio and profile photo.")}</li>
          <li>{t("Your password as a secure one-way hash. We never store or see your actual password.")}</li>
          {passkeys && (
            <li>
              {t(
                "If you sign in with Face ID, a fingerprint or a PIN, we keep the public half of a key your device made for it, the kind of device and browser, and when it was added and last used. Nobody can sign in with that half. Your face, fingerprint and PIN never leave your device. You can remove it in Settings → Account.",
              )}
            </li>
          )}
          {google && (
            <li>
              {t(
                "If you sign in with Google, Google tells us the number of your Google account and its email address, and we keep both so that it opens your account here. We don't get your name, photo, contacts or anything else, and Google learns that you signed in to Storm Central. You can stop using it in Settings → Account.",
              )}
            </li>
          )}
          <li>{t("A sign-in cookie that keeps you signed in. It is used for nothing else.")}</li>
          <li>{t("A cookie for up to 10 minutes while you sign in with a code by email, so that the code works only in your browser.")}</li>
          <li>{t("A cookie for up to a year, also after you sign out, that marks this browser as one that was signed in here. We use it only so that you still get a code or a link for a new password by email when others have asked for too many. It can't sign anybody in, and it doesn't say whose account it was.")}</li>
          {google && <li>{t("Cookies for up to an hour while you sign in with Google, so that the answer from Google works only in your browser.")}</li>}
        </ul>
        <p className={P}>
          {seenBy}
          <strong className="font-semibold text-ink">{t("public")}</strong>
          {seenByWhom}
        </p>
        <ul className={UL}>
          <li>{t("Your report's text, category and photo.")}</li>
          <li>{t("The location and place name you attach, rounded to about 1 km unless you choose to share a precise position.")}</li>
          <li>{t("The weather conditions at the time.")}</li>
          <li>{t("Your comments and confirmations of other reports.")}</li>
          <li>{t("Your username, display name, bio and profile photo.")}</li>
          <li>
            {t(
              "While you share your location as a storm chaser: your position, direction and speed, and your stream link if you add one. It is deleted when you stop, and disappears within 15 minutes of the last update.",
            )}
          </li>
        </ul>
        <p className={P}>
          {t(
            "Photos have their hidden metadata, such as GPS location and camera details, removed when you upload them. Your email address is never shown publicly; it is used only to sign you in and to send password reset emails you request.",
          )}
        </p>
        <p className={P}>
          {t(
            "If you choose to also send a report to mPING, the public weather-report project run by NOAA's National Severe Storms Laboratory and the University of Oklahoma, its report type, time and location are sent there. Your name, account and photo are not.",
          )}
        </p>
      </Section>

      <Section title={t("Blocking, reports and moderation")}>
        <p className={P}>
          {t(
            "If you block someone, we store that you blocked them so neither of you sees the other's posts. If you report a post, comment or account, we store your report, including the reason, any details you add and your username, so moderators can review it. The person you report isn't told who reported them. Moderators can hide or remove content and suspend accounts that break the community guidelines.",
          )}
        </p>
        <p className={P}>
          {t(
            "Rules on our own server read reports, comments, names and bios before they are stored, to stop spam, abuse and other people's private details. When something waits for a moderator, we store why. Reports are also compared with public radar, warning and weather-station data for their place and time. No outside service gets your text or your name for either.",
          )}
        </p>
      </Section>

      <Section title={t("How we use information")}>
        <p className={P}>
          {t(
            "Account information is used only to run the Spotter Network: signing you in, showing your reports and profile, resetting your password and keeping the community safe. It isn't used for advertising, profiling or marketing, and it isn't sold, rented or traded.",
          )}
        </p>
      </Section>

      <Section title={t("Service providers")}>
        <p className={P}>
          {t(
            "The Storm Central web app runs on a server we operate, rented from a hosting company, behind Cloudflare, which also hosts the stormcentralwx.com website; Vercel may stand in for the web app if that server is down. The database is hosted by Turso. They store and process data only to run the service. Password reset emails and sign-in codes are sent through Google's Gmail. Like most web hosts, these providers may keep basic technical logs, such as IP addresses and request times, for security and reliability.",
          )}
        </p>
        {OWN_STANDS_IN && (
          <p className={P}>
            {t(
              "Our own forecast may be worked out on a second server of ours, in Europe. It gets the place, over an encrypted connection, but not who asks, and it doesn't keep it.",
            )}
          </p>
        )}
        {DRIVES && (
          <p className={P}>
            {t(
              "The weather along a drive may be worked out on a second server of ours, in Europe. It gets where the drive begins and ends and when you leave, over an encrypted connection, but not who asks, and it doesn't keep any of it.",
            )}
          </p>
        )}
      </Section>

      <Section title={t("App updates")}>
        <p className={P}>
          {t(
            "The Windows, Mac, Linux and Android apps check GitHub Releases for new versions, and GitHub sees those requests under its own privacy policy. Copies installed from the Microsoft Store may be updated by the Store instead.",
          )}
        </p>
      </Section>

      <Section title={t("Reports about Storm Central")}>
        <p className={P}>
          {t(
            "On our website you can report a mistake or an idea without an account. We keep what you write, the pictures you add, and your device only if you tick that. Place and time data are taken out of pictures. A moderator reads a report before anyone else can. Reports about warnings and security problems are never public.",
          )}
        </p>
        <p className={P}>
          {t(
            "You get a link of your own to your report, to read answers, to write more or to delete it. Whoever has that link can do the same. We can't send it again, because we keep only a fingerprint of it. To keep out spam, your browser solves a small puzzle for each report, and our server counts reports by connection for a day. If that isn't enough one day, Cloudflare Turnstile checks instead that you're a person when you open the form.",
          )}
        </p>
        <p className={P}>
          {t(
            "With your link you can delete your report at any time: it is gone for good, with its pictures and answers. Refused reports are deleted by themselves after 30 days, and pictures 90 days after a report was closed. A report that isn't public is deleted half a year after the last change to it, one about a warning or a security problem after a year. Public reports stay until you or we delete them. The encrypted backups named below keep a copy for up to 30 days, without the pictures.",
          )}
        </p>
      </Section>

      <Section title={t("Keeping and deleting your information")}>
        <p className={P}>
          {t(
            "Your account and reports are kept until you delete them. You can delete your account at any time in Settings → Account, which permanently removes your profile, reports, photos, comments, blocks, the reports you sent and sign-in sessions from our servers. Encrypted backups of the database keep a copy for up to 30 days, then they are deleted too. Information stored on your device stays until you clear it, remove it in Settings or uninstall the app.",
          )}
        </p>
      </Section>

      <Section title={t("Security")}>
        <p className={P}>
          {t(
            "Connections to Storm Central use HTTPS, passwords are hashed, and sign-in cookies are restricted to the Storm Central website. No system is perfectly secure, but we take reasonable steps to protect your information.",
          )}
        </p>
      </Section>

      <Section title={t("Children")}>
        <p className={P}>
          {t(
            "Storm Central isn't directed at children under 13, and we don't knowingly collect personal information from them. If you believe a child has created an account, contact us and we'll delete it.",
          )}
        </p>
      </Section>

      <Section title={t("Your rights")}>
        <p className={P}>
          {t(
            "Depending on where you live, you may have rights to access, correct, export or delete your personal information. You can view and edit your profile and delete your account in the app at any time. For anything else, contact us using the details below.",
          )}
        </p>
      </Section>

      <Section title={t("Changes to this policy")}>
        <p className={P}>
          {t(
            "If this policy changes, the effective date above will be updated. Significant changes will be noted in the app or on the project's release page.",
          )}
        </p>
      </Section>

      <Section title={t("Contact")}>
        <p className={P}>
          {write}
          <a href={`mailto:${CONTACT_EMAIL}`} className={A}>
            {CONTACT_EMAIL}
          </a>
          {orReports}
          <a href={issues} target="_blank" rel="noreferrer" className={A}>
            {issues.replace("https://", "")}
          </a>
          {notPersonal}
        </p>
      </Section>
    </article>
  );
}
