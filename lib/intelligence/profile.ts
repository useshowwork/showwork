// ISIC activity families with local search labels. Keys are stable across label changes.
export const industries: Record<string, string> = {
  "01": "Agriculture and agribusiness",
  "02": "Forestry",
  "03": "Fishing and aquaculture",
  "06": "Oil and gas",
  "08": "Mining and natural resources",
  "10": "Food and beverage",
  "13": "Textiles",
  "14": "Fashion and apparel",
  "15": "Leather and footwear",
  "16": "Wood products",
  "17": "Paper products",
  "18": "Printing",
  "20": "Chemicals and cosmetics",
  "21": "Pharmaceuticals",
  "22": "Rubber and plastics",
  "23": "Building materials",
  "24": "Metals",
  "26": "Consumer electronics",
  "27": "Electrical equipment",
  "28": "Machinery",
  "29": "Automotive",
  "30": "Transport equipment",
  "31": "Furniture",
  "32": "Manufacturing",
  "33": "Industrial repairs",
  "35": "Energy and utilities",
  "35-ren": "Renewable energy and solar",
  "36": "Water supply",
  "38": "Waste and recycling",
  "41": "Construction and engineering",
  "43": "Building trades",
  "46": "Wholesale and distribution",
  "47": "Retail and e-commerce",
  "47-auto": "Vehicle sales",
  "49": "Transportation and logistics",
  "50": "Maritime transport",
  "51": "Aviation",
  "52": "Warehousing",
  "53": "Courier services",
  "55": "Hospitality and tourism",
  "56": "Restaurants and catering",
  "58": "Publishing",
  "59": "Film and videography",
  "59-music": "Music and audio production",
  "60": "Media and entertainment",
  "61": "Telecommunications",
  "62": "Information technology",
  "62-saas": "Software and SaaS",
  "63": "Data services and hosting",
  "64": "Banking and financial services",
  "64-fin": "Fintech and payments",
  "65": "Insurance",
  "66": "Investment services",
  "68": "Real estate",
  "69": "Legal services",
  "69-acc": "Accounting and tax",
  "70": "Consulting",
  "71": "Architecture and engineering",
  "72": "Research and development",
  "73": "Marketing and advertising",
  "74": "Creative and design services",
  "74-home": "Home and interior design",
  "74-photo": "Photography and videography",
  "74-pro": "Professional services",
  "75": "Veterinary services",
  "77": "Rental and leasing",
  "78": "Recruitment",
  "79": "Travel agencies",
  "80": "Security services",
  "81": "Cleaning and facilities",
  "82": "Business support",
  "82-events": "Events and entertainment",
  "84": "Government and public services",
  "85": "Education and training",
  "86": "Healthcare and pharmaceuticals",
  "87": "Residential care",
  "88": "Social work",
  "90": "Arts and culture",
  "91": "Museums and heritage",
  "92": "Gaming and betting",
  "93": "Sports and fitness",
  "94": "Nonprofit organisations",
  "94-faith": "Religious organisations",
  "95": "Consumer repairs",
  "96": "Beauty and personal care",
  "97": "Household services",
  "99": "International organisations",
  other: "Other",
};
const codes =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );
const names = new Intl.DisplayNames(["en"], { type: "region" });
export const countries: Record<string, string> = Object.fromEntries(
  codes.map((c) => [c, names.of(c)!]),
);
export const cities: Record<string, string[]> = {
  NG: "Aba|Abakaliki|Abeokuta|Abuja|Ado Ekiti|Akure|Asaba|Awka|Bauchi|Benin City|Birnin Kebbi|Calabar|Damaturu|Dutse|Enugu|Gombe|Gusau|Ibadan|Ikeja|Ilorin|Jalingo|Jos|Kaduna|Kano|Katsina|Lafia|Lagos|Lokoja|Maiduguri|Makurdi|Minna|Onitsha|Osogbo|Owerri|Port Harcourt|Sokoto|Umuahia|Uyo|Warri|Yenagoa|Yola|Zaria".split(
    "|",
  ),
  GH: ["Accra", "Kumasi", "Tamale"],
  KE: ["Nairobi", "Mombasa"],
  ZA: ["Cape Town", "Johannesburg", "Durban"],
  US: ["New York", "Chicago", "Los Angeles"],
  GB: ["London", "Manchester"],
  CA: ["Toronto", "Vancouver"],
  IN: ["Mumbai", "Delhi"],
  EG: ["Cairo"],
  RW: ["Kigali"],
  UG: ["Kampala"],
  TZ: ["Dar es Salaam"],
  FR: ["Paris"],
  AE: ["Dubai", "Abu Dhabi"],
};
export type Profile = {
  industry: string;
  country: string;
  city: string;
  businessId?: string;
};
export const blank: Profile = { industry: "", country: "", city: "" };
export function cityKey(raw: string) {
  const value = raw.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  return value.length <= 80 && /^[\p{L}][\p{L}\p{M} .’'\-]*$/u.test(value)
    ? value
    : "";
}
export function profile(input: unknown): Profile | null {
  if (!input || typeof input !== "object") return null;
  const { industry, country, city, businessId } = input as Profile;
  if (
    typeof industry !== "string" ||
    !Object.hasOwn(industries, industry) ||
    typeof country !== "string" ||
    !Object.hasOwn(countries, country) ||
    typeof city !== "string" ||
    !cityKey(city) ||
    (businessId !== undefined &&
      (typeof businessId !== "string" || !/^[-a-f0-9]{36}$/.test(businessId)))
  )
    return null;
  let key = cityKey(city);
  if (
    country === "NG" &&
    ["portharcourt", "port-harcourt", "p.h."].includes(key)
  )
    key = "port harcourt";
  return { industry, country, city: key, businessId };
}
