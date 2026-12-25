/**
 * Hand-reviewed links between the yearly KESS school lists (2022-2026).
 *
 * KESS names each year's schools afresh and carries a KEDI code only from
 * 2024, so renames, closures and moves have to be told apart by a person.
 * Nothing here is taken on trust: build-history.ts checks every row against
 * the surveys themselves and refuses to build when a school appears,
 * disappears, changes its name or moves without an entry below, or when an
 * entry no longer matches the surveys.
 *
 * Evidence
 *  - renames: both names stand at the same road address in the two surveys
 *    around the change (checked at build time).
 *  - closed: the survey after `lastYear` lists the school as 폐교 (checked
 *    at build time).
 *  - former sites: the survey address changes in that year (checked at build
 *    time). The surveys give no coordinates, so a former site is the centre
 *    of its 읍·면·동 (`near`, from public/data/emd, 2026-07-01 boundaries)
 *    unless another source places it exactly, as noted on the row.
 */
import type { Lineage } from "./lib/history";

export const renames: Lineage["renames"] = [
  { regionCode: "52130", level: "high", from: "군산상업고등학교", to: "군산상일고등학교", since: 2023 },
  { regionCode: "52140", level: "high", from: "원광정보예술고등학교", to: "원광보건고등학교", since: 2023 },
  { regionCode: "52180", level: "high", from: "학산고등학교", to: "글로벌학산고등학교", since: 2024 },
  { regionCode: "52720", level: "high", from: "진안공업고등학교", to: "한국기술부사관고등학교", since: 2024 },
  { regionCode: "52740", level: "high", from: "백화여자고등학교", to: "백화고등학교", since: 2024 },
  { regionCode: "52750", level: "high", from: "오수고등학교", to: "전북펫고등학교", since: 2024 },
  { regionCode: "52790", level: "high", from: "고창여자고등학교", to: "자유고등학교", since: 2024 },
  { regionCode: "52790", level: "elem", from: "부안초등학교", to: "고창부안초등학교", since: 2024 },
  { regionCode: "52800", level: "high", from: "부안제일고등학교", to: "전북베이커리고등학교", since: 2024 },
  { regionCode: "52710", level: "high", from: "전북하이텍고등학교", to: "수소에너지고등학교", since: 2025 },
  { regionCode: "52770", level: "mid", from: "순창여자중학교", to: "새솔중학교", since: 2025 },
  { regionCode: "52790", level: "high", from: "영선고등학교", to: "전북인공지능고등학교", since: 2025 },
  { regionCode: "52110", level: "high", from: "전주상업정보고등학교", to: "전주여자상업고등학교", since: 2026 },
  { regionCode: "52190", level: "high", from: "남원서진여자고등학교", to: "남원서진고등학교", since: 2026 },
  { regionCode: "52800", level: "high", from: "줄포자동차공업고등학교", to: "전북자동차고등학교", since: 2026 },
];

/** Same address in both surveys, so the same school under a new code. */
export const newCodes: Lineage["newCodes"] = [
  // 영선고 → 전북인공지능고, 450051286 → 450053032. 전북일보 2025-06-17
  // reports the rename: https://jjan.kr/article/20250617580261
  { schoolId: "B000013057", year: 2025 },
  // 전주예술고, 450044054 → 450041502. The name did not change either.
  { schoolId: "B000011892", year: 2025 },
];

export const opened: Lineage["opened"] = [{ schoolId: "kedi:450063186", year: 2026 }]; // 덕유샘학교 (장수)

/** The survey address changed but the school did not move. */
export const sameSite: Lineage["sameSite"] = [
  "B000012971", // 전북대사대부고: 백제대로 567 is 전북대학교's own address; 조경단로 117 is the school's.
  "B000005963", // 전주완산서초: 안행로 127 → 129, two numbers apart on one street.
];

export const formerSites: Lineage["formerSites"] = [
  { schoolId: "B000010251", from: 2022, to: 2022, lat: 35.99316, lng: 126.69811, near: "해신동" }, // 군산동산중, 금동 구영신창길 60-6
  { schoolId: "B000030828", from: 2023, to: 2024, lat: 35.99316, lng: 126.69811, near: "해신동" }, // 군산영광중, two surveys at 동산중's former address, then back home
  { schoolId: "B000030908", from: 2022, to: 2025, lat: 35.99598, lng: 126.75117, near: "구암동" }, // 군산내흥초, 내흥동 사옥2길 33-18
  { schoolId: "B000026490", from: 2022, to: 2023, lat: 35.84723, lng: 127.12603, near: "덕진동" }, // 전라중, 덕진동1가 들사평1길 39
  { schoolId: "B000027502", from: 2022, to: 2023, lat: 35.91281, lng: 127.08429, near: "삼례읍" }, // 삼례동초, 구와로 13
  { schoolId: "B000030756", from: 2022, to: 2023, lat: 35.71315, lng: 126.62739, near: "하서면" }, // 하서초, 서당로 99
];

/**
 * Two schools of one 면 would share its centre, and only the upper one could
 * be clicked: the second stands 0.003° (270 m) east of it.
 */
export const closed: Lineage["closed"] = [
  { id: "closed:daeya-gwangsan", regionCode: "52130", level: "elem", name: "대야초등학교광산분교장", lastYear: 2022, lat: 35.93742, lng: 126.83173, near: "대야면" },
  // 석불로 68 is where 하서초 (B000030756) has stood since 2024.
  { id: "closed:jangsin", regionCode: "52800", level: "elem", name: "장신초등학교", lastYear: 2022, lat: 35.71747, lng: 126.62625 },

  { id: "closed:sinsido-yamido", regionCode: "52130", level: "elem", name: "신시도초등학교야미도분교장", lastYear: 2023, lat: 35.843, lng: 126.4925, near: "옥도면 야미도" },
  { id: "closed:eocheongdo", regionCode: "52130", level: "elem", name: "어청도초등학교", lastYear: 2023, lat: 36.1188, lng: 125.9811, near: "옥도면 어청도" },
  { id: "closed:geumnam", regionCode: "52210", level: "elem", name: "금남초등학교", lastYear: 2023, lat: 35.7153, lng: 127.02949, near: "금산면" },
  { id: "closed:hwayul", regionCode: "52210", level: "elem", name: "화율초등학교", lastYear: 2023, lat: 35.7153, lng: 127.03249, near: "금산면" },
  { id: "closed:gyehwa", regionCode: "52800", level: "elem", name: "계화초등학교", lastYear: 2023, lat: 35.77315, lng: 126.67106, near: "계화면" },
  { id: "closed:baengnyeon", regionCode: "52800", level: "elem", name: "백련초등학교", lastYear: 2023, lat: 35.71315, lng: 126.63039, near: "하서면" },
  { id: "closed:wido-sikdo", regionCode: "52800", level: "elem", name: "위도초등학교식도분교장", lastYear: 2023, lat: 35.632, lng: 126.2829, near: "위도면 식도" },
  { id: "closed:jusan-mid", regionCode: "52800", level: "mid", name: "주산중학교", lastYear: 2023, lat: 35.66528, lng: 126.70865, near: "주산면" },

  { id: "closed:gaeyado", regionCode: "52130", level: "elem", name: "개야도초등학교", lastYear: 2024, lat: 36.0394, lng: 126.551, near: "옥도면 개야도" },
  { id: "closed:geumam-gunsan", regionCode: "52130", level: "elem", name: "금암초등학교", lastYear: 2024, lat: 36.00045, lng: 126.87917, near: "서수면" },
  { id: "closed:maryong", regionCode: "52130", level: "elem", name: "마룡초등학교", lastYear: 2024, lat: 36.00045, lng: 126.88217, near: "서수면" },
  { id: "closed:seonyudo", regionCode: "52130", level: "elem", name: "선유도초등학교", lastYear: 2024, lat: 35.8181, lng: 126.4114, near: "옥도면 선유도" },
  { id: "closed:sinsido", regionCode: "52130", level: "elem", name: "신시도초등학교", lastYear: 2024, lat: 35.82, lng: 126.459, near: "옥도면 신시도" },
  { id: "closed:suji-mid", regionCode: "52190", level: "mid", name: "수지중학교", lastYear: 2024, lat: 35.33381, lng: 127.3751, near: "수지면" },
  { id: "closed:simchang", regionCode: "52210", level: "elem", name: "심창초등학교", lastYear: 2024, lat: 35.85015, lng: 126.76455, near: "진봉면" },
  { id: "closed:sindeok", regionCode: "52750", level: "elem", name: "신덕초등학교", lastYear: 2024, lat: 35.69096, lng: 127.1801, near: "신덕면" },
  { id: "closed:unam-mid", regionCode: "52750", level: "mid", name: "운암중학교", lastYear: 2024, lat: 35.61249, lng: 127.15155, near: "운암면" },
  { id: "closed:seondong", regionCode: "52790", level: "elem", name: "선동초등학교", lastYear: 2024, lat: 35.38343, lng: 126.52703, near: "공음면" },

  { id: "closed:seonyudo-mid", regionCode: "52130", level: "mid", name: "선유도중학교", lastYear: 2025, lat: 35.8181, lng: 126.4144, near: "옥도면 선유도" },
  { id: "closed:dohak", regionCode: "52180", level: "elem", name: "도학초등학교", lastYear: 2025, lat: 35.63014, lng: 126.82774, near: "덕천면" },
  { id: "closed:geumjidong", regionCode: "52190", level: "elem", name: "금지동초등학교", lastYear: 2025, lat: 35.34007, lng: 127.28168, near: "금지면" },
  // The next five are still in the location file of 2026-03-20, at the
  // survey's address; 무풍중 shares 무풍고's.
  { id: "closed:biryong", regionCode: "52210", level: "elem", name: "비룡초등학교", lastYear: 2025, lat: 35.84412, lng: 126.98982 },
  { id: "closed:mupung-mid", regionCode: "52730", level: "mid", name: "무풍중학교", lastYear: 2025, lat: 35.96676, lng: 127.84647 },
  { id: "closed:mupung-high", regionCode: "52730", level: "high", name: "무풍고등학교", lastYear: 2025, lat: 35.96676, lng: 127.84647 },
  { id: "closed:budang", regionCode: "52730", level: "elem", name: "부당초등학교", lastYear: 2025, lat: 36.0156, lng: 127.58028 },
  { id: "closed:sangseo", regionCode: "52800", level: "elem", name: "상서초등학교", lastYear: 2025, lat: 35.70785, lng: 126.65991 },
];
