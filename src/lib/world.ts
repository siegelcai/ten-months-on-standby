import countries from 'i18n-iso-countries';
import { countryName } from './stats';

/**
 * Countries (UN members, Vatican City, Taiwan and Kosovo) and territories by continent, ISO alpha-2.
 * Territories can be marked but don't count towards the country total.
 */
const CONTINENTS: { name: string; countries: string; territories: string }[] = [
  { name: 'Africa', countries: 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW', territories: 'EH IO RE SH YT' },
  { name: 'Asia', countries: 'AF AM AZ BH BD BT BN KH CN GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE', territories: 'HK MO' },
  { name: 'Europe', countries: 'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA', territories: 'AX FO GG GI IM JE SJ' },
  { name: 'North America', countries: 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US', territories: 'AI AW BL BM BQ CW GL GP KY MF MQ MS PM PR SX TC VG VI' },
  { name: 'South America', countries: 'AR BO BR CL CO EC GY PY PE SR UY VE', territories: 'FK GF' },
  { name: 'Oceania', countries: 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU', territories: 'AS CC CK CX GU MP NC NF NU PF PN TK UM WF' },
  { name: 'Antarctica', countries: '', territories: 'AQ BV GS HM TF' },
];

/** Everyday search terms that aren't in the ISO names. */
const EXTRA_TERMS: Record<string, string> = {
  US: 'usa america', IL: 'palestine west bank gaza', GB: 'great britain england scotland wales northern ireland', NL: 'holland', CI: 'ivory coast',
  MM: 'burma', SZ: 'swaziland', CZ: 'czech republic', TR: 'turkiye', TL: 'east timor', CV: 'cabo verde', VA: 'vatican', BQ: 'bonaire saba',
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Place { code: string; name: string; continent: string; territory: boolean; search: string }

const sortName = (n: string) => n.replace(/^The /, '');
const split = (s: string) => s.split(' ').filter(Boolean);
export const PLACES: Place[] = CONTINENTS.flatMap((c) => {
  const place = (territory: boolean) => (code: string): Place => {
    const name = countryName(code);
    const all = countries.getName(code, 'en', { select: 'all' }) ?? [];
    return { code, name, continent: c.name, territory, search: fold([name, ...all, EXTRA_TERMS[code] ?? ''].join(' ')) };
  };
  return [...split(c.countries).map(place(false)), ...split(c.territories).map(place(true))]
    .sort((a, b) => sortName(a.name).localeCompare(sortName(b.name)));
});

/** Subdivisions, counted on their own and never towards the country total. ISO 3166-2 codes. */
const regions = (country: string, group: string, list: string, uncounted = false): Place[] => list.split(', ').map((entry) => {
  const name = entry.slice(3);
  return { code: `${country}-${entry.slice(0, 2)}`, name, continent: group, territory: uncounted, search: fold(name) };
});
export const US_STATES: Place[] = [
  ...regions('US', 'States', 'AL Alabama, AK Alaska, AZ Arizona, AR Arkansas, CA California, CO Colorado, CT Connecticut, DE Delaware, FL Florida, GA Georgia, HI Hawaii, ID Idaho, IL Illinois, IN Indiana, IA Iowa, KS Kansas, KY Kentucky, LA Louisiana, ME Maine, MD Maryland, MA Massachusetts, MI Michigan, MN Minnesota, MS Mississippi, MO Missouri, MT Montana, NE Nebraska, NV Nevada, NH New Hampshire, NJ New Jersey, NM New Mexico, NY New York, NC North Carolina, ND North Dakota, OH Ohio, OK Oklahoma, OR Oregon, PA Pennsylvania, RI Rhode Island, SC South Carolina, SD South Dakota, TN Tennessee, TX Texas, UT Utah, VT Vermont, VA Virginia, WA Washington, WV West Virginia, WI Wisconsin, WY Wyoming'),
  ...regions('US', 'Federal district', 'DC Washington DC', true),
];
export const CA_PROVINCES: Place[] = [
  ...regions('CA', 'Provinces', 'AB Alberta, BC British Columbia, MB Manitoba, NB New Brunswick, NL Newfoundland and Labrador, NS Nova Scotia, ON Ontario, PE Prince Edward Island, QC Quebec, SK Saskatchewan'),
  ...regions('CA', 'Territories', 'NT Northwest Territories, NU Nunavut, YT Yukon', true),
];

export const COUNTRY_TOTAL = PLACES.filter((p) => !p.territory).length;

const byCode = new Map([...PLACES, ...US_STATES, ...CA_PROVINCES].map((p) => [p.code, p]));
/** How many of the marked codes count as countries (no territories, states or provinces). */
export const countCountries = (codes: string[]) => PLACES.filter((p) => !p.territory && codes.includes(p.code)).length;
export const placeByCode = (code: string) => byCode.get(code);
export const isPlace = (code: string) => byCode.has(code);

export const matchesPlace = (p: Place, query: string) => {
  const q = fold(query.trim());
  return !q || p.code.slice(-2).toLowerCase() === q || p.search.startsWith(q) || p.search.includes(` ${q}`);
};

/** The three checklists, each with its own total. `extra` names the places that can be marked but aren't counted. */
export const PLACE_SETS: Record<'countries' | 'states' | 'provinces', { label: string; noun: string; places: Place[]; extra: [one: string, many: string] }> = {
  countries: { label: 'Countries', noun: 'countries', places: PLACES, extra: ['territory', 'territories'] },
  states: { label: 'US states', noun: 'states', places: US_STATES, extra: ['federal district', 'federal districts'] },
  provinces: { label: 'Provinces', noun: 'provinces', places: CA_PROVINCES, extra: ['territory', 'territories'] },
};
