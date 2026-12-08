/**
 * Team badge styling: [primary, secondary, pattern].
 *
 * These are original generated badges in each club's colours, not official crests.
 * Official club logos are trademarks and need a licence (most odds feeds include one),
 * so set `logo` in TEAM_LOGOS below once you have licensed artwork.
 */
export type Pattern = "plain" | "stripes" | "halves" | "hoops" | "sash";
type Style = [primary: string, secondary: string, pattern?: Pattern];

/** Licensed logo URLs by team name. Any team listed here shows its logo instead of a generated badge. */
export const TEAM_LOGOS: Record<string, string> = {};

const S: Record<string, Style> = {
  // England
  Arsenal: ["#EF0107", "#FFFFFF"],
  "Manchester City": ["#6CABDD", "#FFFFFF"],
  Liverpool: ["#C8102E", "#00B2A9"],
  Chelsea: ["#034694", "#FFFFFF"],
  Tottenham: ["#FFFFFF", "#132257"],
  "Manchester United": ["#DA291C", "#FBE122"],
  Newcastle: ["#FFFFFF", "#241F20", "stripes"],
  "Aston Villa": ["#670E36", "#95BFE5"],
  Brighton: ["#FFFFFF", "#0057B8", "stripes"],
  "West Ham": ["#7A263A", "#1BB1E7"],
  "Crystal Palace": ["#1B458F", "#C4122E", "stripes"],
  Fulham: ["#FFFFFF", "#000000"],
  Brentford: ["#FFFFFF", "#E30613", "stripes"],
  Everton: ["#003399", "#FFFFFF"],
  "Nottingham Forest": ["#DD0000", "#FFFFFF"],
  Bournemouth: ["#DA291C", "#000000", "stripes"],
  Wolves: ["#FDB913", "#231F20"],
  "Leeds United": ["#FFFFFF", "#FFCD00"],
  Sunderland: ["#FFFFFF", "#EB172B", "stripes"],
  Burnley: ["#6C1D45", "#99D6EA"],
  // Spain
  "Real Madrid": ["#FFFFFF", "#FEBE10"],
  Barcelona: ["#A50044", "#004D98", "stripes"],
  "Atletico Madrid": ["#FFFFFF", "#CB3524", "stripes"],
  "Athletic Bilbao": ["#FFFFFF", "#EE2523", "stripes"],
  Villarreal: ["#FFE667", "#005187"],
  "Real Sociedad": ["#FFFFFF", "#0067B1", "stripes"],
  "Real Betis": ["#FFFFFF", "#00954C", "stripes"],
  Sevilla: ["#FFFFFF", "#D4001F"],
  Valencia: ["#FFFFFF", "#EE3524"],
  Girona: ["#FFFFFF", "#CD2534", "stripes"],
  "Celta Vigo": ["#8AC3EE", "#FFFFFF"],
  Osasuna: ["#D91A21", "#0A346F"],
  Getafe: ["#005999", "#FFFFFF"],
  Mallorca: ["#E20613", "#000000"],
  "Rayo Vallecano": ["#FFFFFF", "#E53027", "sash"],
  Espanyol: ["#FFFFFF", "#007FC8", "stripes"],
  // Italy
  Inter: ["#0068A8", "#000000", "stripes"],
  Napoli: ["#12A0D7", "#FFFFFF"],
  Juventus: ["#FFFFFF", "#000000", "stripes"],
  "AC Milan": ["#FB090B", "#000000", "stripes"],
  Atalanta: ["#1E71B8", "#000000", "stripes"],
  Roma: ["#8E1F2F", "#F0BC42"],
  Lazio: ["#87D8F7", "#FFFFFF"],
  Fiorentina: ["#482E92", "#FFFFFF"],
  Bologna: ["#A21C26", "#1A2F48", "stripes"],
  Torino: ["#8A1E03", "#FFFFFF"],
  Udinese: ["#FFFFFF", "#000000", "stripes"],
  Genoa: ["#AD1919", "#002B5C", "halves"],
  Como: ["#003DA5", "#FFFFFF"],
  Cagliari: ["#A1192D", "#002350", "halves"],
  Parma: ["#FFFFFF", "#1B4094"],
  Lecce: ["#FFED00", "#DB2B1F", "stripes"],
  // Germany
  "Bayern Munich": ["#DC052D", "#FFFFFF"],
  "Bayer Leverkusen": ["#E32221", "#000000"],
  "Borussia Dortmund": ["#FDE100", "#000000"],
  "RB Leipzig": ["#FFFFFF", "#DD0741"],
  "Eintracht Frankfurt": ["#000000", "#E1000F"],
  Stuttgart: ["#FFFFFF", "#E32219", "hoops"],
  Freiburg: ["#E2001A", "#000000"],
  Wolfsburg: ["#65B32E", "#FFFFFF"],
  Monchengladbach: ["#FFFFFF", "#000000"],
  Mainz: ["#C3141E", "#FFFFFF"],
  "Werder Bremen": ["#1D9053", "#FFFFFF"],
  Hoffenheim: ["#1961B5", "#FFFFFF"],
  Augsburg: ["#FFFFFF", "#BA3733"],
  "Union Berlin": ["#EB1923", "#FFD600"],
  // France
  PSG: ["#004170", "#DA291C"],
  Marseille: ["#FFFFFF", "#2FAEE0"],
  Monaco: ["#FFFFFF", "#E51B22", "sash"],
  Lille: ["#E01E13", "#24216A"],
  Lyon: ["#FFFFFF", "#DA001A"],
  Nice: ["#C8102E", "#000000", "stripes"],
  Lens: ["#ED1C24", "#FFF200", "stripes"],
  Rennes: ["#E13327", "#000000"],
  Strasbourg: ["#009FE3", "#FFFFFF"],
  Toulouse: ["#5B2E82", "#FFFFFF"],
  Nantes: ["#FCD405", "#00A650"],
  Brest: ["#E30613", "#FFFFFF"],
  // Nigeria
  Enyimba: ["#0033A0", "#FFFFFF"],
  "Rangers International": ["#D71920", "#FFFFFF"],
  "Remo Stars": ["#6CABDD", "#0B1F4B"],
  "Rivers United": ["#0054A6", "#FFFFFF"],
  "Kano Pillars": ["#FFD200", "#008751"],
  "Shooting Stars": ["#1D4E9E", "#FFFFFF"],
  "Plateau United": ["#008751", "#FFFFFF"],
  "Lobi Stars": ["#F58220", "#000000"],
  "Akwa United": ["#F47B20", "#FFFFFF"],
  "Kwara United": ["#FFD200", "#006B3F"],
  "Bendel Insurance": ["#FFD200", "#0033A0"],
  "Abia Warriors": ["#FFFFFF", "#D71920"],
  Heartland: ["#D71920", "#FFD200"],
  // Netherlands, Portugal, Turkey
  PSV: ["#ED1C24", "#FFFFFF", "stripes"],
  Ajax: ["#FFFFFF", "#D2122E", "sash"],
  Feyenoord: ["#ED1C24", "#FFFFFF", "halves"],
  "AZ Alkmaar": ["#DB0021", "#FFFFFF"],
  Twente: ["#E3001B", "#FFFFFF"],
  Benfica: ["#E83030", "#FFFFFF"],
  Porto: ["#FFFFFF", "#00428C", "stripes"],
  "Sporting CP": ["#008057", "#FFFFFF", "hoops"],
  Braga: ["#DC0714", "#FFFFFF"],
  Galatasaray: ["#A90432", "#FDB912", "halves"],
  Fenerbahce: ["#163962", "#FFED00", "stripes"],
  Besiktas: ["#FFFFFF", "#000000", "stripes"],
  Trabzonspor: ["#7D0A2C", "#5CB8E4", "halves"],
  // Africa and Middle East
  "Mamelodi Sundowns": ["#FFD700", "#007A33"],
  "Orlando Pirates": ["#000000", "#FFFFFF"],
  "Kaizer Chiefs": ["#FDB913", "#000000"],
  "Al Ahly": ["#C8102E", "#FFFFFF"],
  Zamalek: ["#FFFFFF", "#C8102E", "hoops"],
  Pyramids: ["#0B4EA2", "#FFFFFF"],
  "Al Hilal": ["#0057B8", "#FFFFFF"],
  "Al Nassr": ["#FFD100", "#003DA5"],
  "Al Ittihad": ["#FFD100", "#000000", "stripes"],
  "Al Ahli": ["#00713D", "#FFFFFF"],
  // Americas
  Flamengo: ["#C8102E", "#000000", "hoops"],
  Palmeiras: ["#006437", "#FFFFFF"],
  Botafogo: ["#FFFFFF", "#000000", "stripes"],
  Fluminense: ["#870A28", "#00613C", "stripes"],
  "Sao Paulo": ["#FFFFFF", "#FE0000", "hoops"],
  Corinthians: ["#FFFFFF", "#000000"],
  Santos: ["#FFFFFF", "#000000"],
  Gremio: ["#0D80BF", "#000000", "stripes"],
  Internacional: ["#E5050F", "#FFFFFF"],
  Cruzeiro: ["#003DA5", "#FFFFFF"],
  "Inter Miami": ["#F7B5CD", "#231F20"],
  LAFC: ["#000000", "#C39E6D"],
  "LA Galaxy": ["#FFFFFF", "#00245D", "sash"],
  "Seattle Sounders": ["#5D9741", "#005595"],
  "Atlanta United": ["#80000A", "#000000", "stripes"],
  "Club America": ["#FFE600", "#001E62"],
  "Cruz Azul": ["#0047AB", "#FFFFFF"],
  Guadalajara: ["#FFFFFF", "#CD1731", "stripes"],
  Monterrey: ["#FFFFFF", "#0C2340", "stripes"],
  "Tigres UANL": ["#FDB913", "#00529B"],
  // Basketball
  "Boston Celtics": ["#007A33", "#FFFFFF"],
  "Oklahoma City Thunder": ["#007AC1", "#EF3B24"],
  "Denver Nuggets": ["#0E2240", "#FEC524"],
  "Cleveland Cavaliers": ["#860038", "#FDBB30"],
  "New York Knicks": ["#006BB6", "#F58426"],
  "Minnesota Timberwolves": ["#0C2340", "#78BE20"],
  "Los Angeles Lakers": ["#552583", "#FDB927"],
  "Milwaukee Bucks": ["#00471B", "#EEE1C6"],
  "Golden State Warriors": ["#1D428A", "#FFC72C"],
  "Dallas Mavericks": ["#00538C", "#B8C4CA"],
  "Houston Rockets": ["#CE1141", "#C4CED4"],
  "Phoenix Suns": ["#1D1160", "#E56020"],
  "Miami Heat": ["#98002E", "#F9A01B"],
  "Philadelphia 76ers": ["#006BB6", "#ED174C"],
  "Orlando Magic": ["#0077C0", "#C4CED4"],
  "Indiana Pacers": ["#002D62", "#FDBB30"],
  "Sacramento Kings": ["#5A2D81", "#63727A"],
  "Atlanta Hawks": ["#E03A3E", "#C1D32F"],
  "Chicago Bulls": ["#CE1141", "#000000"],
  "San Antonio Spurs": ["#C4CED4", "#000000"],
  Panathinaikos: ["#007A3D", "#FFFFFF"],
  Olympiacos: ["#D5001C", "#FFFFFF", "stripes"],
  Partizan: ["#000000", "#FFFFFF", "stripes"],
  "Crvena Zvezda": ["#E4002B", "#FFFFFF", "stripes"],
  "Maccabi Tel Aviv": ["#FFD400", "#00529F"],
  Zalgiris: ["#006B3F", "#FFFFFF"],
  // Ice hockey
  "Florida Panthers": ["#C8102E", "#041E42"],
  "Edmonton Oilers": ["#FF4C00", "#041E42"],
  "Colorado Avalanche": ["#6F263D", "#236192"],
  "Dallas Stars": ["#006847", "#8F8F8C"],
  "Carolina Hurricanes": ["#CC0000", "#000000"],
  "New York Rangers": ["#0038A8", "#CE1126"],
  "Toronto Maple Leafs": ["#00205B", "#FFFFFF"],
  "Vegas Golden Knights": ["#B4975A", "#333F42"],
  "Tampa Bay Lightning": ["#002868", "#FFFFFF"],
  "Winnipeg Jets": ["#041E42", "#AC162C"],
  "Boston Bruins": ["#FFB81C", "#000000"],
  "Vancouver Canucks": ["#00205B", "#00843D"],
  "New Jersey Devils": ["#CE1126", "#000000"],
  "Los Angeles Kings": ["#111111", "#A2AAAD"],
  "Minnesota Wild": ["#154734", "#A6192E"],
  "Washington Capitals": ["#C8102E", "#041E42"],
  "CSKA Moscow": ["#D52B1E", "#0039A6"],
  "SKA St. Petersburg": ["#0033A0", "#E4002B"],
  "Spartak Moscow": ["#E4002B", "#FFFFFF", "sash"],
  "Dynamo Moscow": ["#0057B8", "#FFFFFF"],
};

const FALLBACK: [string, string][] = [
  ["#1D4ED8", "#FFFFFF"], ["#B91C1C", "#FFFFFF"], ["#047857", "#FFFFFF"], ["#F59E0B", "#111827"],
  ["#7C3AED", "#FFFFFF"], ["#0E7490", "#FDE68A"], ["#111827", "#F97316"], ["#BE185D", "#FFFFFF"],
  ["#FFFFFF", "#1D4ED8"], ["#FFFFFF", "#B91C1C"], ["#15803D", "#FACC15"], ["#1E3A8A", "#F87171"],
];
const PATTERNS: Pattern[] = ["plain", "plain", "stripes", "halves", "hoops", "sash"];

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function teamStyle(name: string): { primary: string; secondary: string; pattern: Pattern } {
  const known = S[name];
  if (known) return { primary: known[0], secondary: known[1], pattern: known[2] ?? "plain" };
  const h = hash(name);
  const [primary, secondary] = FALLBACK[h % FALLBACK.length];
  return { primary, secondary, pattern: PATTERNS[(h >>> 8) % PATTERNS.length] };
}

/** Short code such as "MCI" or "ARS" for large badges. */
export function teamCode(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
}
