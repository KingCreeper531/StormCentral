import { addressFeed } from "./address";
import { alertsFeed } from "./alerts";
import { autoOutlookFeed } from "./auto-outlook";
import { buoysFeed } from "./buoys";
import { aviationAdvisoriesFeed, aviationAirportFeed, aviationMetarsFeed, aviationNowFeed } from "./aviation";
import { canadaAlertsFeed } from "./canada-alerts";
import { canadaFrenchFeed } from "./canada-french";
import { climateFeed } from "./climate";
import { floodGaugesFeed } from "./flood-gauges";
import { forecastRecordFeed } from "./forecast-record";
import { forecasterNotesFeed } from "./forecaster-notes";
import { gaugePostFeed } from "./gauge-post";
import { gnssFeed } from "./gnss";
import { hazardsFeed } from "./hazards";
import { newsFeed } from "./news";
import { outlookFeed } from "./outlook";
import { outlookRecordFeed } from "./outlook-record";
import { intlTimesFeed, noaaTimesFeed, radarProductsFeed, radarScansFeed } from "./radar";
import { recentWarningsFeed } from "./recent-warnings";
import { riversFeed } from "./rivers";
import { spaceWeatherFeed } from "./space-weather";
import { stormCellsFeed } from "./storm-cells";
import { pastWarningsFeed } from "./past-warnings";
import { stormHistoryFeed } from "./storm-history";
import { stormReportsFeed } from "./storm-reports";
import { surgeFeed } from "./surge";
import { tropicalFeed } from "./tropical";
import { typhoonsFeed } from "./typhoons";
import type { Feed } from "./types";
import { waterAlertsFeed } from "./water-alerts";
import { waterTempsFeed } from "./water-temps";
import { webcamsFeed } from "./webcams";
import { whatCameFeed } from "./what-came";
import { wildfiresFeed } from "./wildfires";

/** Every weather feed by route path. Route handlers import their own feed directly. */
export const FEEDS: ReadonlyMap<string, Feed> = new Map(
  [
    alertsFeed,
    canadaAlertsFeed,
    canadaFrenchFeed,
    hazardsFeed,
    outlookFeed,
    autoOutlookFeed,
    spaceWeatherFeed,
    riversFeed,
    gnssFeed,
    radarScansFeed,
    radarProductsFeed,
    noaaTimesFeed,
    intlTimesFeed,
    stormReportsFeed,
    stormCellsFeed,
    tropicalFeed,
    surgeFeed,
    typhoonsFeed,
    floodGaugesFeed,
    forecasterNotesFeed,
    climateFeed,
    wildfiresFeed,
    waterAlertsFeed,
    waterTempsFeed,
    webcamsFeed,
    buoysFeed,
    aviationMetarsFeed,
    aviationNowFeed,
    aviationAirportFeed,
    aviationAdvisoriesFeed,
    newsFeed,
    stormHistoryFeed,
    pastWarningsFeed,
    addressFeed,
    forecastRecordFeed,
    outlookRecordFeed,
    gaugePostFeed,
    whatCameFeed,
    recentWarningsFeed,
  ].map((f) => [f.path, f as Feed]),
);
