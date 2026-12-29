import countries from 'i18n-iso-countries';
import { countryName } from './stats';

/** Countries (UN members and observers, plus Taiwan and Kosovo) and territories by continent, ISO alpha-2. */
const CONTINENTS: { name: string; countries: string; territories: string }[] = [
  { name: 'Africa', countries: 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW', territories: 'EH IO RE SH YT' },
  { name: 'Asia', countries: 'AF AM AZ BH BD BT BN KH CN GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE', territories: 'HK MO' },
  { name: 'Europe', countries: 'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA', territories: 'AX FO GG GI IM JE SJ' },
  { name: 'North America', countries: 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US', territories: 'AI AW BL BM BQ CW GL GP KY MF MQ MS PM PR SX TC VG VI' },
  { name: 'South America', countries: 'AR BO BR CL CO EC GY PY PE SR UY VE', territories: 'FK GF' },
  { name: 'Oceania', countries: 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU', territories: 'AS CC CK CX GU MP NC NF NU PF PN TK UM WF' },
  { name: 'Antarctica', countries: '', territories: 'AQ BV GS HM TF' },
];

/** Everyday search terms that aren't in the ISO names. */
const EXTRA_TERMS: Record<string, string> = {
  US: 'usa america', GB: 'great britain england scotland wales northern ireland', NL: 'holland', CI: 'ivory coast',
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
export const COUNTRY_TOTAL = PLACES.filter((p) => !p.territory).length;

const byCode = new Map(PLACES.map((p) => [p.code, p]));
export const isPlace = (code: string) => byCode.has(code);

export const matchesPlace = (p: Place, query: string) => {
  const q = fold(query.trim());
  return !q || p.code.toLowerCase() === q || p.search.startsWith(q) || p.search.includes(` ${q}`);
};
