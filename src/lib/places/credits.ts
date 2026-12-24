/**
 * Whose lists the answers of places.ts are made from, for the small print and the credits page. The words are from each
 * source's own page or document (`page`).
 */
import type { PlaceKind } from "./places";

export interface PlaceCredit {
  /** What comes from it. */
  of: readonly (PlaceKind | "people")[];
  /** Short, for the small print beside the answer. */
  short: string;
  /** For the credits page: as the source writes it itself, where it says how. */
  credit: string;
  /** What it says about using it. Null: nothing found on a page of its own. */
  terms: string | null;
  licenses: readonly { name: string; url: string | null }[];
  /** Where `terms` and `credit` are from, or else the list itself. */
  page: string;
  /** What a license with conditions wants to be told: that this isn't the list as it was. */
  changes: string | null;
  /** What isn't on it, to say beside it. */
  gaps: string | null;
}

const CHANGED = "Cleaned, merged with other lists and shortened to a name and a position.";

export const PLACE_CREDITS: readonly PlaceCredit[] = [
  {
    of: ["people"],
    short: "U.S. Census Bureau",
    credit: "2020 Census State Redistricting Data (Public Law 94-171) Summary File. Prepared by the U.S. Census Bureau, 2021.",
    terms: null,
    licenses: [{ name: "Work of the U.S. Government", url: null }],
    page: "https://www2.census.gov/programs-surveys/decennial/2020/technical-documentation/complete-tech-docs/summary-file/2020Census_PL94_171Redistricting_StatesTechDoc_English.pdf",
    changes: null,
    gaps: null,
  },
  {
    of: ["school"],
    short: "National Center for Education Statistics",
    credit: "U.S. Department of Education, National Center for Education Statistics, Education Demographic and Geographic Estimates (EDGE) Program, Common Core of Data and Private School Universe Survey.",
    terms: "Unless specifically noted, all information contained herein is in the public domain.",
    licenses: [{ name: "Public domain", url: null }],
    page: "https://nces.ed.gov/programs/edge/docs/EDGE_GEOCODE_PUBLIC_TECHDOC.pdf",
    changes: null,
    gaps: "Many private schools are missing: not all of them answer the survey, and nobody asks those in Puerto Rico.",
  },
  {
    of: ["care", "hospital", "emergencyHospital"],
    short: "Centers for Medicare & Medicaid Services",
    credit: "Centers for Medicare & Medicaid Services (CMS)",
    terms: "Works of the U.S. Government are in the public domain and you don’t need permission to reuse them, but an attribution to the agency as the source is appreciated. Your materials, however, shouldn’t give the false impression that the government’s endorsing your commercial products or services.",
    licenses: [{ name: "Work of the U.S. Government", url: "https://www.usa.gov/government-works" }],
    page: "https://data.cms.gov/sites/default/files/2024-10/7ef65521-65a4-41ed-b600-3a0011f8ec4b/API%20Guide%20Formatted%201_6.pdf",
    changes: null,
    gaps: null,
  },
  {
    of: ["care", "mobileHomes", "hospital", "emergencyHospital"],
    short: "HIFLD Archive (SeerAI)",
    credit: "SeerAI, Inc. (2025). HIFLD Archive. Retrieved from https://www.seer.ai/",
    terms: "The HIFLD archive provided by SeerAI is released under the Creative Commons Attribution 4.0 International (CC BY 4.0).",
    licenses: [{ name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }],
    page: "https://source.coop/seerai/hifld",
    changes: CHANGED,
    gaps: "Assisted living homes: none in Michigan, Pennsylvania, Puerto Rico and Washington, D.C., and only the large ones in Georgia, Hawaii and Washington State. Mobile home parks: a list of 2013 to 2024, many seen only on aerial pictures, so some are gone; none in Puerto Rico, Hawaii and Washington, D.C.",
  },
  {
    of: ["airport"],
    short: "Federal Aviation Administration",
    credit: "Federal Aviation Administration, Aeronautical Information Services, 28 Day NASR Subscription",
    terms: null,
    licenses: [{ name: "Work of the U.S. Government", url: null }],
    page: "https://nfdc.faa.gov/webContent/28DaySub/extra/",
    changes: null,
    gaps: "Only airports open to the public.",
  },
  {
    // Only positions, of some hospitals and care homes. Every row there names its own source and license.
    of: ["hospital", "care"],
    short: "Overture Maps Foundation",
    credit: "Overture Maps Foundation",
    terms: null,
    licenses: [
      { name: "CDLA Permissive 2.0", url: "https://cdla.dev/permissive-2-0/" },
      { name: "Apache License 2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" },
      { name: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
    ],
    page: "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/release/",
    changes: CHANGED,
    gaps: null,
  },
];
