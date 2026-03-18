// ============================================================
// Google Apps Script - 자기소개 수집 백엔드 API
// 배포: 확장 프로그램 > Apps Script > 배포 > 웹 앱
//   - 실행: 나
//   - 액세스: 모든 사용자 (익명 허용)
// ============================================================

const SHEET_ID     = "여기에_스프레드시트_ID_입력";
const DATA_SHEET   = "Sheet1";          // 제출 데이터 저장 시트
const CONFIG_SHEET = "Config";          // 필드 설정 저장 시트
// 이미지 업로드 기능은 사용하지 않음

// 어드민 비밀 코드
const SECRET_CODE = "김민재02";

// 기본 필드 설정 (Config 시트가 없을 때 사용)
const DEFAULT_FIELDS = [
  { id: "name",     label: "이름",           type: "text",     required: true  },
  { id: "major",    label: "학과",           type: "text",     required: true  },
  { id: "intro",    label: "한 줄 소개",      type: "textarea", required: true  },
  { id: "field",    label: "관심 분야",       type: "select",   required: false,
    options: ["프론트엔드", "백엔드", "AI/ML", "데이터", "모바일", "DevOps", "기타"] },
  { id: "likes",    label: "좋아하는 것",     type: "text",     required: false },
  { id: "dislikes", label: "싫어하는 것",     type: "text",     required: false },
  { id: "mbti",     label: "MBTI",           type: "select",   required: false,
    options: ["INTJ","INTP","ENTJ","ENTP","INFJ","INFP","ENFJ","ENFP",
              "ISTJ","ISFJ","ESTJ","ESFJ","ISTP","ISFP","ESTP","ESFP"] },
  { id: "goal",     label: "멋사 하면서 목표", type: "textarea", required: false },
];

// ============================================================
// 유틸 함수
// ============================================================

/** Config 시트 가져오기 (없으면 생성 + 기본값 저장) */
function getConfigSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sheet = ss.getSheetByName(CONFIG_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_SHEET);
    sheet.getRange("A1").setValue(JSON.stringify(DEFAULT_FIELDS));
  }
  return sheet;
}

/** 현재 필드 설정 배열 반환 */
function getFields() {
  try {
    const val = getConfigSheet().getRange("A1").getValue();
    const fields = val ? JSON.parse(val) : DEFAULT_FIELDS;
    return (fields || []).filter(f => f.type !== "image");
  } catch (e) {
    return DEFAULT_FIELDS;
  }
}

/** 데이터 시트 가져오기 (없으면 생성) */
function getDataSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  return ss.getSheetByName(DATA_SHEET) || ss.insertSheet(DATA_SHEET);
}

/**
 * 데이터 시트 헤더를 현재 필드와 동기화
 * — 새 필드는 오른쪽에 추가, 기존 컬럼은 유지 (과거 데이터 보존)
 * @returns {string[]} 최종 헤더 배열
 */
function syncHeaders(sheet, fields) {
  const allIds = fields.map(f => f.id).concat(["timestamp"]);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(allIds);
    return allIds;
  }

  const existing = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  allIds.forEach(id => {
    if (!existing.includes(id)) {
      const col = sheet.getLastColumn() + 1;
      sheet.getRange(1, col).setValue(id);
      existing.push(id);
    }
  });
  return existing;
}

// ============================================================
// GET 핸들러
// ============================================================

/**
 * ?action=data    — 제출 데이터 전체 반환
 * ?action=config  — 필드 설정 반환
 * ?action=verify&code=XXX — 어드민 코드 검증
 */
function doGet(e) {
  const action = (e.parameter && e.parameter.action) || "data";

  try {
    if (action === "config") {
      return json({ result: "success", fields: getFields() });
    }

    if (action === "verify") {
      const code = e.parameter.code || "";
      return json({ result: code === SECRET_CODE ? "success" : "error" });
    }

    // action === "data"
    const sheet = getDataSheet();
    if (sheet.getLastRow() <= 1) return json({ result: "success", data: [] });

    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const rows    = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();

    const data = rows.map(row => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = row[i]; });
      return obj;
    });

    return json({ result: "success", data });

  } catch (err) {
    console.error("doGet 오류:", err);
    return json({ result: "error", message: err.toString() });
  }
}

// ============================================================
// POST 핸들러
// ============================================================

/**
 * body.action === "submit"     — 자기소개 데이터 저장
 * body.action === "saveConfig" — 필드 설정 저장 (코드 검증 필요)
 *
 * ※ CORS: Content-Type: text/plain 으로 전송하면 preflight 없이
 *   Apps Script 응답을 읽을 수 있음 (Simple Request)
 */
function doPost(e) {
  try {
    const body   = JSON.parse(e.postData.contents);
    const action = body.action || "submit";

    if (action === "saveConfig") {
      if (body.code !== SECRET_CODE) {
        return json({ result: "error", message: "잘못된 코드입니다." });
      }
      getConfigSheet().getRange("A1").setValue(JSON.stringify(body.fields));
      return json({ result: "success" });
    }

    // action === "submit"
    const fields  = getFields();
    const sheet   = getDataSheet();
    const headers = syncHeaders(sheet, fields);

    const row = headers.map(h =>
      h === "timestamp"
        ? new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
        : (body[h] !== undefined ? body[h] : "")
    );

    sheet.appendRow(row);
    return json({ result: "success" });

  } catch (err) {
    console.error("doPost 오류:", err);
    return json({ result: "error", message: err.toString() });
  }
}

/** JSON 응답 헬퍼 */
function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
