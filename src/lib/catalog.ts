import type { SportId } from "./types";

export interface Period {
  label: string;
  /** minutes on the game clock */
  game: number;
  /** minutes of real time the period takes */
  real: number;
}

export interface SportConfig {
  id: SportId;
  name: string;
  model: "poisson" | "normal";
  periods: Period[];
  /** real minutes of each break between periods */
  breaks: number[];
  breakLabel: string;
}

export const SPORTS: Record<SportId, SportConfig> = {
  football: {
    id: "football",
    name: "Football",
    model: "poisson",
    periods: [
      { label: "1H", game: 45, real: 45 },
      { label: "2H", game: 45, real: 45 },
    ],
    breaks: [15],
    breakLabel: "HT",
  },
  basketball: {
    id: "basketball",
    name: "Basketball",
    model: "normal",
    periods: [
      { label: "Q1", game: 12, real: 24 },
      { label: "Q2", game: 12, real: 24 },
      { label: "Q3", game: 12, real: 24 },
      { label: "Q4", game: 12, real: 24 },
    ],
    breaks: [3, 12, 3],
    breakLabel: "Break",
  },
  hockey: {
    id: "hockey",
    name: "Ice Hockey",
    model: "poisson",
    periods: [
      { label: "P1", game: 20, real: 35 },
      { label: "P2", game: 20, real: 35 },
      { label: "P3", game: 20, real: 35 },
    ],
    breaks: [15, 15],
    breakLabel: "Break",
  },
};

export const SPORT_ORDER: SportId[] = ["football", "basketball", "hockey"];

export interface League {
  id: string;
  sport: SportId;
  name: string;
  country: string;
  /** flag file name in /public/flags */
  cc: string;
  /** featured leagues are shown on the home page and in the sidebar */
  top?: boolean;
  /**
   * The Odds API sport key. Only leagues the feed also publishes results for are mapped,
   * because a bet that cannot be settled automatically should not be offered.
   */
  feed?: string;
  /** kickoff window in UTC hours; end may exceed 24 to spill past midnight */
  window: [number, number];
  /** min/max fixtures generated per day */
  perDay: [number, number];
  /** expected goals per team (poisson) or expected total points (normal) */
  base: number;
  /** teams, listed roughly strongest first — order drives the strength rating */
  teams: string[];
}

export const LEAGUES: League[] = [
  {
    id: "eng-pl", feed: "soccer_epl", sport: "football", name: "Premier League", country: "England", cc: "gb-eng", top: true,
    window: [12, 20.5], perDay: [3, 6], base: 1.4,
    teams: ["Arsenal", "Manchester City", "Liverpool", "Chelsea", "Tottenham", "Manchester United", "Newcastle", "Aston Villa", "Brighton", "West Ham", "Crystal Palace", "Fulham", "Brentford", "Everton", "Nottingham Forest", "Bournemouth", "Wolves", "Leeds United", "Sunderland", "Burnley"],
  },
  {
    id: "nga-npfl", sport: "football", name: "NPFL", country: "Nigeria", cc: "ng", top: true,
    window: [13, 17], perDay: [3, 5], base: 1.1,
    teams: ["Enyimba", "Rangers International", "Remo Stars", "Rivers United", "Kano Pillars", "Shooting Stars", "Plateau United", "Lobi Stars", "Akwa United", "Kwara United", "Bendel Insurance", "Abia Warriors", "Heartland", "Niger Tornadoes", "Katsina United", "Bayelsa United"],
  },
  {
    id: "esp-ll", sport: "football", name: "La Liga", country: "Spain", cc: "es", top: true,
    window: [12, 21], perDay: [3, 5], base: 1.3,
    teams: ["Real Madrid", "Barcelona", "Atletico Madrid", "Athletic Bilbao", "Villarreal", "Real Sociedad", "Real Betis", "Sevilla", "Valencia", "Girona", "Celta Vigo", "Osasuna", "Getafe", "Mallorca", "Rayo Vallecano", "Espanyol"],
  },
  {
    id: "ita-sa", sport: "football", name: "Serie A", country: "Italy", cc: "it", top: true,
    window: [11.5, 20], perDay: [3, 5], base: 1.3,
    teams: ["Inter", "Napoli", "Juventus", "AC Milan", "Atalanta", "Roma", "Lazio", "Fiorentina", "Bologna", "Torino", "Udinese", "Genoa", "Como", "Cagliari", "Parma", "Lecce"],
  },
  {
    id: "ger-bl", sport: "football", name: "Bundesliga", country: "Germany", cc: "de", top: true,
    window: [13.5, 19.5], perDay: [2, 5], base: 1.55,
    teams: ["Bayern Munich", "Bayer Leverkusen", "Borussia Dortmund", "RB Leipzig", "Eintracht Frankfurt", "Stuttgart", "Freiburg", "Wolfsburg", "Monchengladbach", "Mainz", "Werder Bremen", "Hoffenheim", "Augsburg", "Union Berlin"],
  },
  {
    id: "fra-l1", sport: "football", name: "Ligue 1", country: "France", cc: "fr", top: true,
    window: [12, 20], perDay: [2, 4], base: 1.35,
    teams: ["PSG", "Marseille", "Monaco", "Lille", "Lyon", "Nice", "Lens", "Rennes", "Strasbourg", "Toulouse", "Nantes", "Brest"],
  },
  {
    id: "ned-ed", sport: "football", name: "Eredivisie", country: "Netherlands", cc: "nl",
    window: [11, 19], perDay: [2, 4], base: 1.6,
    teams: ["PSV", "Ajax", "Feyenoord", "AZ Alkmaar", "Twente", "Utrecht", "Heerenveen", "Groningen", "NEC Nijmegen", "Sparta Rotterdam"],
  },
  {
    id: "por-pl", sport: "football", name: "Primeira Liga", country: "Portugal", cc: "pt",
    window: [14, 21], perDay: [2, 4], base: 1.3,
    teams: ["Benfica", "Porto", "Sporting CP", "Braga", "Vitoria Guimaraes", "Famalicao", "Rio Ave", "Estoril", "Casa Pia", "Moreirense"],
  },
  {
    id: "tur-sl", feed: "soccer_turkey_super_league", sport: "football", name: "Super Lig", country: "Turkey", cc: "tr",
    window: [10, 18], perDay: [2, 4], base: 1.45,
    teams: ["Galatasaray", "Fenerbahce", "Besiktas", "Trabzonspor", "Basaksehir", "Samsunspor", "Goztepe", "Kasimpasa", "Konyaspor", "Antalyaspor"],
  },
  {
    id: "rsa-psl", sport: "football", name: "Premiership", country: "South Africa", cc: "za",
    window: [13, 18], perDay: [2, 4], base: 1.1,
    teams: ["Mamelodi Sundowns", "Orlando Pirates", "Kaizer Chiefs", "Stellenbosch", "Sekhukhune United", "AmaZulu", "Golden Arrows", "TS Galaxy", "Polokwane City", "Richards Bay"],
  },
  {
    id: "egy-pl", sport: "football", name: "Premier League", country: "Egypt", cc: "eg",
    window: [14, 19], perDay: [2, 4], base: 1.1,
    teams: ["Al Ahly", "Zamalek", "Pyramids", "Al Masry", "Ismaily", "Smouha", "ENPPI", "Ceramica Cleopatra", "Al Ittihad Alexandria", "Modern Sport"],
  },
  {
    id: "sau-pl", feed: "soccer_saudi_arabia_pro_league", sport: "football", name: "Pro League", country: "Saudi Arabia", cc: "sa",
    window: [14, 18.5], perDay: [2, 4], base: 1.45,
    teams: ["Al Hilal", "Al Nassr", "Al Ittihad", "Al Ahli", "Al Qadsiah", "Al Shabab", "Al Ettifaq", "Al Taawoun", "Al Fateh", "Al Khaleej"],
  },
  {
    id: "jpn-j1", feed: "soccer_japan_j_league", sport: "football", name: "J1 League", country: "Japan", cc: "jp",
    window: [4, 10.5], perDay: [3, 5], base: 1.3,
    teams: ["Vissel Kobe", "Sanfrecce Hiroshima", "Kashima Antlers", "Yokohama F. Marinos", "Kawasaki Frontale", "Urawa Reds", "Gamba Osaka", "Cerezo Osaka", "FC Tokyo", "Nagoya Grampus", "Kashiwa Reysol", "Avispa Fukuoka"],
  },
  {
    id: "aus-al", feed: "soccer_australia_aleague", sport: "football", name: "A-League", country: "Australia", cc: "au",
    window: [3, 9.5], perDay: [2, 4], base: 1.5,
    teams: ["Melbourne City", "Sydney FC", "Central Coast Mariners", "Melbourne Victory", "Western Sydney Wanderers", "Adelaide United", "Wellington Phoenix", "Brisbane Roar", "Macarthur FC", "Perth Glory"],
  },
  {
    id: "bra-sa", feed: "soccer_brazil_campeonato", sport: "football", name: "Serie A", country: "Brazil", cc: "br",
    window: [19, 25], perDay: [3, 5], base: 1.25,
    teams: ["Flamengo", "Palmeiras", "Botafogo", "Fluminense", "Sao Paulo", "Corinthians", "Atletico Mineiro", "Internacional", "Gremio", "Cruzeiro", "Bahia", "Santos"],
  },
  {
    id: "usa-mls", feed: "soccer_usa_mls", sport: "football", name: "MLS", country: "USA", cc: "us",
    window: [22, 27.5], perDay: [3, 5], base: 1.5,
    teams: ["Inter Miami", "LAFC", "LA Galaxy", "Columbus Crew", "FC Cincinnati", "Seattle Sounders", "Philadelphia Union", "Atlanta United", "New York City FC", "Orlando City", "Portland Timbers", "Austin FC"],
  },
  {
    id: "mex-lmx", feed: "soccer_mexico_ligamx", sport: "football", name: "Liga MX", country: "Mexico", cc: "mx",
    window: [23, 28.5], perDay: [3, 5], base: 1.35,
    teams: ["Club America", "Cruz Azul", "Monterrey", "Tigres UANL", "Toluca", "Guadalajara", "Pachuca", "Pumas UNAM", "Leon", "Santos Laguna", "Atlas", "Tijuana"],
  },
  {
    // real-feed only: the simulated engine generates no fixtures for an empty team list
    id: "uefa-cl", feed: "soccer_uefa_champs_league", sport: "football", name: "Champions League", country: "Europe", cc: "eu", top: true,
    window: [17, 20], perDay: [0, 0], base: 1.4,
    teams: [],
  },
  {
    id: "usa-nba", feed: "basketball_nba", sport: "basketball", name: "NBA", country: "USA", cc: "us", top: true,
    window: [23, 27.5], perDay: [4, 7], base: 228,
    teams: ["Boston Celtics", "Oklahoma City Thunder", "Denver Nuggets", "Cleveland Cavaliers", "New York Knicks", "Minnesota Timberwolves", "Los Angeles Lakers", "Milwaukee Bucks", "Golden State Warriors", "Dallas Mavericks", "Houston Rockets", "Phoenix Suns", "Miami Heat", "Philadelphia 76ers", "Orlando Magic", "Indiana Pacers", "Sacramento Kings", "Atlanta Hawks", "Chicago Bulls", "San Antonio Spurs"],
  },
  {
    id: "eur-el", feed: "basketball_euroleague", sport: "basketball", name: "EuroLeague", country: "Europe", cc: "eu", top: true,
    window: [16, 20.5], perDay: [3, 5], base: 164,
    teams: ["Real Madrid", "Panathinaikos", "Olympiacos", "Fenerbahce", "Barcelona", "Monaco", "Anadolu Efes", "Maccabi Tel Aviv", "Partizan", "Crvena Zvezda", "Zalgiris", "Bayern Munich", "Olimpia Milano", "Virtus Bologna"],
  },
  {
    id: "aus-nbl", feed: "basketball_nbl", sport: "basketball", name: "NBL", country: "Australia", cc: "au",
    window: [4, 10], perDay: [3, 5], base: 180,
    teams: ["Melbourne United", "Perth Wildcats", "Sydney Kings", "Illawarra Hawks", "Tasmania JackJumpers", "Brisbane Bullets", "Adelaide 36ers", "New Zealand Breakers", "South East Melbourne Phoenix", "Cairns Taipans"],
  },
  {
    id: "chn-cba", sport: "basketball", name: "CBA", country: "China", cc: "cn",
    window: [9, 13.5], perDay: [3, 5], base: 212,
    teams: ["Liaoning Flying Leopards", "Guangdong Southern Tigers", "Xinjiang Flying Tigers", "Zhejiang Golden Bulls", "Shanghai Sharks", "Beijing Ducks", "Shanxi Loongs", "Shenzhen Leopards", "Guangsha Lions", "Qingdao Eagles"],
  },
  {
    id: "usa-nhl", feed: "icehockey_nhl", sport: "hockey", name: "NHL", country: "USA", cc: "us", top: true,
    window: [23, 27], perDay: [3, 6], base: 3.0,
    teams: ["Florida Panthers", "Edmonton Oilers", "Colorado Avalanche", "Dallas Stars", "Carolina Hurricanes", "New York Rangers", "Toronto Maple Leafs", "Vegas Golden Knights", "Tampa Bay Lightning", "Winnipeg Jets", "Boston Bruins", "Vancouver Canucks", "New Jersey Devils", "Los Angeles Kings", "Minnesota Wild", "Washington Capitals"],
  },
  {
    id: "rus-khl", sport: "hockey", name: "KHL", country: "Russia", cc: "ru",
    window: [9, 17], perDay: [3, 6], base: 2.6,
    teams: ["Metallurg Magnitogorsk", "SKA St. Petersburg", "CSKA Moscow", "Ak Bars Kazan", "Lokomotiv Yaroslavl", "Dynamo Moscow", "Avangard Omsk", "Salavat Yulaev", "Traktor Chelyabinsk", "Spartak Moscow", "Avtomobilist", "Torpedo"],
  },
  {
    id: "swe-shl", feed: "icehockey_sweden_hockey_league", sport: "hockey", name: "SHL", country: "Sweden", cc: "se",
    window: [14, 19], perDay: [2, 4], base: 2.7,
    teams: ["Skelleftea AIK", "Farjestad BK", "Frolunda HC", "Lulea HF", "Vaxjo Lakers", "Rogle BK", "Linkoping HC", "Brynas IF", "Orebro HK", "Timra IK"],
  },
];

export const LEAGUE_BY_ID: Record<string, League> = Object.fromEntries(
  LEAGUES.map((l) => [l.id, l]),
);

/** Leagues to show: every league in demo mode, only feed-backed leagues when the real feed is on. */
export const visibleLeagues = (feedOn: boolean) => LEAGUES.filter((l) => (feedOn ? Boolean(l.feed) : l.teams.length > 0));
