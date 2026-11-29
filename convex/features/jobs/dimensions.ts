// What a role's free text says about its country, place and kind of job, for trends. Feeds write
// these however they like, so this is a best guess: what it can't place isn't counted there.

export const dimensions = ["country", "place", "title"] as const
export type Dimension = (typeof dimensions)[number]

export const weekMs = 7 * 24 * 60 * 60 * 1000
// The epoch was a Thursday, so this makes weeks start on Monday.
const monday = 4 * 24 * 60 * 60 * 1000

/** The Monday, 00:00 UTC, that starts the week `ms` falls in. */
export const weekOf = (ms: number) => Math.floor((ms - monday) / weekMs) * weekMs + monday

/** This week, so far, and the 12 before it. */
export const weeksShown = 13

export const comparedWeeks = 4
// Below this, a percentage says more about chance than about the market.
const fewestCompared = 5

// The first week counted as roles were posted. Weeks before it lack roles that closed before
// counting began, so comparing them to later weeks shows growth that may not be real.
const countedFrom = Date.UTC(2026, 10, 9)

/** From when both weeks compared by `changeOf` are whole. */
export const comparableFrom = countedFrom + comparedWeeks * 2 * weekMs

/** The last full weeks against those before them, given each week's roles, this week last. */
export const changeOf = (roles: number[]) => {
  const full = roles.slice(0, -1)
  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0)
  const recent = sum(full.slice(-comparedWeeks))
  const before = sum(full.slice(-comparedWeeks * 2, -comparedWeeks))
  if (before < fewestCompared) return "—"
  const percent = Math.round(((recent - before) / before) * 100)
  return percent > 0 ? `↑ ${percent}%` : percent < 0 ? `↓ ${-percent}%` : "No change"
}

export const keyOf = (label: string) =>
  label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()

const states =
  "Alabama AL,Alaska AK,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Hawaii HI,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY"
const provinces =
  "Alberta AB,British Columbia BC,Manitoba MB,New Brunswick NB,Newfoundland NL,Nova Scotia NS,Ontario ON,Quebec QC,Saskatchewan SK"

const regionsOf = (list: string, country: string) =>
  list.split(",").flatMap((region) => {
    const at = region.lastIndexOf(" ")
    return [
      [keyOf(region.slice(0, at)), country],
      // Only as codes after a place: "Paris, IN" is Indiana, but "IN" alone isn't.
      [`, ${keyOf(region.slice(at + 1))}`, country],
    ] as [string, string][]
  })

const us = "United States"
const uk = "United Kingdom"

const otherNames: Record<string, string> = {
  usa: us,
  us: us,
  "u.s.": us,
  "u.s.a.": us,
  america: us,
  uk,
  "u.k.": uk,
  "great britain": uk,
  england: uk,
  scotland: uk,
  wales: uk,
  uae: "United Arab Emirates",
  ksa: "Saudi Arabia",
  korea: "South Korea",
  "czech republic": "Czechia",
  turkey: "Türkiye",
  holland: "Netherlands",
  suisse: "Switzerland",
  svizzera: "Switzerland",
  polska: "Poland",
  "viet nam": "Vietnam",
  // Its long names read oddly.
  "hong kong": "Hong Kong",
  myanmar: "Myanmar",
  "bosnia and herzegovina": "Bosnia and Herzegovina",
  "trinidad and tobago": "Trinidad and Tobago",
}

// Feeds that name only the city. Each is a place even where it's also a state or a country.
// ponytail: only the cities seen most in the catalog. Add to it when "Unlisted" grows.
const cities: Record<string, string> = Object.fromEntries(
  (
    [
      [
        us,
        "San Francisco,San Francisco Bay Area,SF,New York,New York City,NYC,Seattle,Austin,Boston,Chicago,Los Angeles,Denver,Atlanta,Miami,Dallas,Palo Alto,Mountain View,San Jose,San Diego,Cleveland,Washington,Menlo Park,Bellevue,Pittsburgh,Philadelphia,Houston",
      ],
      [uk, "London,Manchester,Edinburgh,Cambridge"],
      [
        "Germany",
        "Berlin,Munich,München,Hamburg,Frankfurt,Cologne,Köln,Stuttgart,Düsseldorf,Bremen,Leipzig,Dresden,Hanover,Hannover,Nuremberg,Nürnberg,Essen,Dortmund,Duisburg,Bochum,Bonn,Karlsruhe,Mannheim,Heidelberg,Potsdam,Freiburg,Wiesbaden,Mainz,Kiel,Aachen,Augsburg,Darmstadt",
      ],
      [
        "Poland",
        "Warsaw,Warszawa,Kraków,Cracow,Wrocław,Wroclaw,Gdańsk,Gdynia,Sopot,Poznań,Łódź,Lodz,Katowice,Szczecin,Lublin,Bydgoszcz,Białystok,Bialystok,Rzeszów,Opole,Toruń,Olsztyn,Kielce",
      ],
      // Cantons named like their city read as the city.
      [
        "Switzerland",
        "Zürich,Bern,Berne,Lucerne,Luzern,Basel,Geneva,Genève,Genf,Lausanne,Lugano,Winterthur,Fribourg,Neuchâtel,Solothurn,Schaffhausen,Zug,Schwyz,Glarus,St. Gallen,St Gallen,Sankt Gallen,Biel,Bienne",
      ],
      [
        "Indonesia",
        "Jakarta,DKI Jakarta,Surabaya,Bandung,Medan,Semarang,Yogyakarta,Jogja,Denpasar,Bali,Makassar,Tangerang,South Tangerang,Bekasi,Depok,Bogor,Batam,Palembang,Malang,Jambi,Bengkulu,Gorontalo",
      ],
      // Every province: nearly all share their capital's name. Not Nan, which reads like a blank.
      [
        "Thailand",
        "Bangkok,Pattaya,Hat Yai,Amnat Charoen,Ang Thong,Bueng Kan,Buriram,Buri Ram,Chachoengsao,Chai Nat,Chainat,Chaiyaphum,Chanthaburi,Chiang Mai,Chiang Rai,Chonburi,Chon Buri,Chumphon,Kalasin,Kamphaeng Phet,Kanchanaburi,Khon Kaen,Krabi,Lampang,Lamphun,Loei,Lopburi,Lop Buri,Mae Hong Son,Maha Sarakham,Mukdahan,Nakhon Nayok,Nakhon Pathom,Nakhon Phanom,Nakhon Ratchasima,Nakhon Sawan,Nakhon Si Thammarat,Narathiwat,Nong Bua Lamphu,Nong Khai,Nonthaburi,Pathum Thani,Pattani,Phang Nga,Phatthalung,Phayao,Phetchabun,Phetchaburi,Phichit,Phitsanulok,Ayutthaya,Phra Nakhon Si Ayutthaya,Phrae,Phuket,Prachinburi,Prachin Buri,Prachuap Khiri Khan,Ranong,Ratchaburi,Rayong,Roi Et,Sa Kaeo,Sakon Nakhon,Samut Prakan,Samut Sakhon,Samut Songkhram,Saraburi,Satun,Sing Buri,Sisaket,Si Sa Ket,Songkhla,Sukhothai,Suphan Buri,Surat Thani,Surin,Tak,Trang,Trat,Ubon Ratchathani,Udon Thani,Uthai Thani,Uttaradit,Yala,Yasothon",
      ],
      // The 34 provinces since 2025, plus older ones feeds still name.
      [
        "Vietnam",
        "Hanoi,Ha Noi,Ho Chi Minh City,Ho Chi Minh,HCMC,Saigon,Sai Gon,Hai Phong,Haiphong,Da Nang,Danang,Đà Nẵng,Hue,Can Tho,Tuyen Quang,Cao Bang,Lai Chau,Lao Cai,Thai Nguyen,Dien Bien,Điện Biên,Lang Son,Son La,Phu Tho,Bac Ninh,Quang Ninh,Hung Yen,Ninh Binh,Thanh Hoa,Nghe An,Ha Tinh,Quang Tri,Quang Ngai,Gia Lai,Khanh Hoa,Lam Dong,Lâm Đồng,Dak Lak,Đắk Lắk,Dong Nai,Đồng Nai,Tay Ninh,Vinh Long,Dong Thap,Đồng Tháp,Ca Mau,An Giang,Binh Duong,Bac Giang,Vinh Phuc,Hai Duong,Long An,Vung Tau,Quang Nam,Binh Dinh,Nha Trang,Bien Hoa,Biên Hòa,Thu Duc,Thủ Đức",
      ],
      ["France", "Paris,Lyon"],
      ["Netherlands", "Amsterdam,Rotterdam"],
      ["Ireland", "Dublin"],
      ["Spain", "Madrid,Barcelona"],
      ["Canada", "Toronto,Vancouver,Montreal"],
      ["Australia", "Sydney,Melbourne"],
      ["India", "Bengaluru,Bangalore,Hyderabad,Mumbai,Delhi,Gurugram,Pune"],
      ["Japan", "Tokyo"],
      ["Israel", "Tel Aviv"],
      ["Saudi Arabia", "Riyadh,Jeddah,Dammam,Khobar,Al Khobar"],
      ["Iraq", "Baghdad,Erbil,Basra,Basrah"],
      ["South Korea", "Seoul"],
      ["Sweden", "Stockholm"],
      ["Singapore", "Singapore"],
      ["Hong Kong", "Hong Kong"],
    ] as const
  ).flatMap(([country, list]) => list.split(",").map((city) => [keyOf(city), country]))
)

// Regions not named like a city, by name only: Swiss and German codes collide with US ones.
const regions = [
  [
    "Germany",
    "Baden-Württemberg,Bavaria,Bayern,Brandenburg,Hesse,Hessen,Lower Saxony,Niedersachsen,Mecklenburg-Vorpommern,Mecklenburg-Western Pomerania,North Rhine-Westphalia,Nordrhein-Westfalen,NRW,Rhineland-Palatinate,Rheinland-Pfalz,Saarland,Saxony,Sachsen,Saxony-Anhalt,Sachsen-Anhalt,Schleswig-Holstein,Thuringia,Thüringen",
  ],
  [
    "Poland",
    "Masovian,Mazowieckie,Lesser Poland,Małopolskie,Malopolskie,Greater Poland,Wielkopolskie,Silesian,Silesia,Śląskie,Lower Silesian,Lower Silesia,Dolnośląskie,Pomeranian,Pomorskie,West Pomeranian,Zachodniopomorskie,Łódzkie,Lodzkie,Kuyavian-Pomeranian,Kujawsko-Pomorskie,Lublin,Lubelskie,Subcarpathian,Podkarpackie,Podlaskie,Warmian-Masurian,Warmińsko-Mazurskie,Świętokrzyskie,Holy Cross,Opolskie,Lubusz,Lubuskie",
  ],
  [
    "Switzerland",
    "Aargau,Argovie,Appenzell Ausserrhoden,Appenzell Innerrhoden,Basel-Landschaft,Basel-Land,Basel-Stadt,Graubünden,Grisons,Jura,Nidwalden,Obwalden,Thurgau,Ticino,Tessin,Uri,Valais,Wallis,Vaud,Waadt",
  ],
  [
    "Indonesia",
    "Aceh,North Sumatra,Sumatera Utara,West Sumatra,Sumatera Barat,Riau,Riau Islands,Kepulauan Riau,South Sumatra,Sumatera Selatan,Bangka Belitung,Bangka Belitung Islands,Kepulauan Bangka Belitung,Lampung,West Java,Jawa Barat,Central Java,Jawa Tengah,East Java,Jawa Timur,Banten,Special Region of Yogyakarta,DI Yogyakarta,Special Capital Region of Jakarta,West Nusa Tenggara,Nusa Tenggara Barat,East Nusa Tenggara,Nusa Tenggara Timur,West Kalimantan,Kalimantan Barat,Central Kalimantan,Kalimantan Tengah,South Kalimantan,Kalimantan Selatan,East Kalimantan,Kalimantan Timur,North Kalimantan,Kalimantan Utara,North Sulawesi,Sulawesi Utara,Central Sulawesi,Sulawesi Tengah,South Sulawesi,Sulawesi Selatan,Southeast Sulawesi,Sulawesi Tenggara,West Sulawesi,Sulawesi Barat,Maluku,North Maluku,Maluku Utara,Papua,West Papua,Papua Barat,South Papua,Papua Selatan,Central Papua,Papua Tengah,Highland Papua,Papua Pegunungan,Southwest Papua,Papua Barat Daya",
  ],
] as const

let known: Map<string, string> | undefined

// Georgia the state first: far more roles are in Atlanta than in Tbilisi.
const countryNames = () => {
  if (known) return known
  const english = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" })
  const german = new Intl.DisplayNames(["de"], { type: "region", fallback: "none" })
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
  const countries = letters
    .flatMap((a) => letters.map((b) => a + b))
    .flatMap((code) => {
      const name = english.of(code)
      return name && name !== "Unknown Region" ? [{ name, german: german.of(code) ?? name }] : []
    })
  known = new Map([
    ...regions.flatMap(([country, list]) =>
      list.split(",").map((region) => [keyOf(region), country] as [string, string])
    ),
    // Personio's feeds name countries in German ("Schweiz"). English names win where they meet.
    ...countries.map(({ name, german }) => [keyOf(german), name] as [string, string]),
    ...countries.map(({ name }) => [keyOf(name), name] as [string, string]),
    ...Object.entries(otherNames).map(
      ([name, country]) => [keyOf(name), country] as [string, string]
    ),
    ...regionsOf(states, us),
    ...regionsOf(provinces, "Canada"),
  ])
  return known
}

// One place in a location that may list several. " and " is left alone: "Trinidad and Tobago".
const partsOf = (location: string) =>
  location
    .split(/[;|•/\n]|\s[-–—]\s|\sor\s/i)
    .map((part) =>
      part
        .replace(/\([^)]*\)?|\)/g, " ")
        .replace(/^\s*US-(?=\w)|-HQ\b/g, "")
        .replace(/\bremote\b[\s:-]*/gi, " ")
        .replace(/\s(or|and)\s*$/i, "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
    .filter((segments) => segments.length > 0)

const countryOfPart = (segments: string[]) => {
  const names = countryNames()
  for (let i = segments.length - 1; i >= 0; i--) {
    // "Masovian Voivodeship", "Województwo mazowieckie" and "Zurich HQ" add a word to the name.
    const key = keyOf(segments[i]!).replace(
      /^(wojewodztwo|canton of|province of) | (voivodeship|province|canton|region|governorate|hq|based|office)$/,
      ""
    )
    const found = names.get(key) ?? (i > 0 ? names.get(`, ${key}`) : undefined) ?? cities[key]
    if (found) return found
  }
  return undefined
}

export const spacedLocation = (location: string) =>
  location.replace(/(\p{L})[-–](remote|hybrid)\b/giu, "$1 - $2")

/** Every country a location names, or `fallback` if it names none. */
export const countriesOf = (location: string, fallback?: string) => {
  const found = new Set(partsOf(location).flatMap((part) => countryOfPart(part) ?? []))
  return found.size ? [...found] : fallback ? [fallback] : []
}

// Says how someone works or nothing at all, rather than where.
const notPlaces =
  /^(friendly|hybrid|distributed|in[- ]office|on[- ]?site|anywhere|global|worldwide|hub|flexible|home ?office|wfh|work from home|multiple locations?|various|tbd|emea|apac|latam|americas|europe|asia|north america)$/i

// Keyed the way lookups are, so "München" (key "munchen") finds Munich.
const samePlace: Record<string, string> = Object.fromEntries(
  Object.entries({
    nyc: "New York",
    sf: "San Francisco",
    "san francisco bay area": "San Francisco",
    "new york city": "New York",
    bangalore: "Bengaluru",
    münchen: "Munich",
    köln: "Cologne",
    hannover: "Hanover",
    nürnberg: "Nuremberg",
    warszawa: "Warsaw",
    cracow: "Kraków",
    wroclaw: "Wrocław",
    lodz: "Łódź",
    bialystok: "Białystok",
    genève: "Geneva",
    genf: "Geneva",
    luzern: "Lucerne",
    berne: "Bern",
    "st gallen": "St. Gallen",
    "sankt gallen": "St. Gallen",
    bienne: "Biel",
    "dki jakarta": "Jakarta",
    jogja: "Yogyakarta",
    "buri ram": "Buriram",
    chainat: "Chai Nat",
    "chon buri": "Chonburi",
    "lop buri": "Lopburi",
    "phra nakhon si ayutthaya": "Ayutthaya",
    "prachin buri": "Prachinburi",
    "si sa ket": "Sisaket",
    "ha noi": "Hanoi",
    "ho chi minh": "Ho Chi Minh City",
    hcmc: "Ho Chi Minh City",
    saigon: "Ho Chi Minh City",
    "sai gon": "Ho Chi Minh City",
    haiphong: "Hai Phong",
    danang: "Da Nang",
    "đà nẵng": "Da Nang",
    "điện biên": "Dien Bien",
    "lâm đồng": "Lam Dong",
    "đắk lắk": "Dak Lak",
    "đồng nai": "Dong Nai",
    "đồng tháp": "Dong Thap",
    "biên hòa": "Bien Hoa",
    "thủ đức": "Thu Duc",
  }).map(([name, place]) => [keyOf(name), place])
)

/** Every city or similar a location names, plus "Remote" for a remote role. */
export const placesOf = (location: string, remote: boolean) => {
  const names = countryNames()
  const places = partsOf(location).flatMap(([first]) => {
    const key = keyOf(first!)
    if (key in cities) return [samePlace[key] ?? first!]
    return notPlaces.test(key) || names.has(key) || !/\p{L}/u.test(key)
      ? []
      : [samePlace[key] ?? first!]
  })
  return [...new Map([...places, ...(remote ? ["Remote"] : [])].map((p) => [keyOf(p), p])).values()]
}

const seniority = /^(senior|sr\.?|junior|jr\.?|staff\+?|principal|mid[- ]level|entry[- ]level)\s+/i
const level = /\s+(i{1,3}|iv|l{2,3}|[1-5])$/i
const bareLead = /^(associate |assistant |vice )?(director|manager|head|vp|president)$/i

/** A title without its seniority, level or team, so "Sr. Software Engineer II, Payments" and
 * "Software Engineer" are one kind of job. Null if nothing's left. */
export const titleOf = (title: string) => {
  const [first = "", second] = title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b[mwfd]\/[mwfd]\/[mwfd]\b/gi, " ")
    .split(/\s[-–—|]\s|[-–—]\s|,\s*|:\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  let job = first
  while (seniority.test(job)) job = job.replace(seniority, "")
  job = job.replace(level, "").slice(0, 80).trim()
  // "Director, Product Finance" says nothing without the second part.
  if (second && bareLead.test(job)) job = `${job}, ${second}`.slice(0, 80)
  return job || null
}
