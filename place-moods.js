/*
 * ==========================================================================
 *  가게별 상황 근거 (place-moods.js)
 * ==========================================================================
 *
 *  결과에서 고른 상황과 맞는 가게를 앞에 보여 주고, 이유 한 줄을 붙일 때 써요.
 *  ⚠️ places.js의 intro(한 줄 소개) · when(이럴 때 좋아요) · tip(방문 전 확인)에
 *     실제로 적힌 내용만 근거로 삼아요. 근거가 없으면 적지 않아요(목록에서 빠지지는 않아요).
 *
 *  모양:  "가게 id": [ { mood: "상황 value", reason: "화면에 보일 이유 한 줄", from: "근거 칸" } ],
 *    mood   : flow.js 상황 보기의 value ("시간 많음" "잠깐" "식사 후" "식사 전" "연인" "친구" "혼자" "가족")
 *    reason : 해요체 한 문장
 *    from   : 근거가 적힌 places.js 칸 (운영자 확인용, 화면에 안 나옴)
 * ==========================================================================
 */

const PLACE_MOODS = {
  // 공개 동네 (교동·택지·유천·지변동)
  "samsan-gamjatang": [
    { mood: "친구", reason: "여럿이 식사하기 좋아요.", from: "when: 여럿이 식사하거나 반주할 때" },
    { mood: "가족", reason: "여럿이 식사하기 좋아요.", from: "when: 여럿이 식사하거나 반주할 때" }
  ],
  "chachadong": [
    { mood: "혼자", reason: "혼자 들르기 좋아요.", from: "intro: 혼자 들르기 좋은 / when: 혼자 가볍게 먹거나" }
  ],
  "gelato-casa": [
    { mood: "식사 후", reason: "식사 후 들르기 좋아요.", from: "when: 식사 후 새로운 맛을 찾을 때" }
  ],

  // 지금은 보기에서 뺀 동네 (다시 공개할 때를 위해 근거만 정리)
  "after-image": [
    { mood: "혼자", reason: "넓은 바 테이블에서 혼자 책을 읽거나 작업하기 좋아요.", from: "intro·when" }
  ],
  "itsumo-ramen": [
    { mood: "혼자", reason: "혼자 앉기 좋은 바가 있어요.", from: "intro: 혼자 앉기 좋은 바" }
  ],
  "yeongchun-siktak": [
    { mood: "혼자", reason: "혼자 먹기 좋아요.", from: "when: 혼자 먹거나" }
  ],
  "pickup-to-you": [
    { mood: "혼자", reason: "1인석이 있어요.", from: "tip: 1인석이 있어요" }
  ],
  "paro-donkatsu": [
    { mood: "연인", reason: "바다를 보며 데이트하기 좋아요.", from: "when: 바다를 보며 데이트하거나" },
    { mood: "가족", reason: "엘리베이터와 아기 의자가 있어요.", from: "when: 아이와 외식할 때 / tip: 엘리베이터와 아기 의자" }
  ],
  "bossanova-gangneung": [
    { mood: "친구", reason: "여럿이 바다를 보며 쉬기 좋아요.", from: "when: 여럿이 바다를 보거나" }
  ],
  "cafe-cops": [
    { mood: "친구", reason: "여럿이 들르기 좋아요.", from: "when: 여럿이 들르거나" }
  ]
};
