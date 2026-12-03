import type { Holiday } from './types'

/** 排除日依日期排序 */
export const byDate = (a: Holiday, b: Holiday) => a.date.localeCompare(b.date)

/**
 * 預設排除的台灣放假日：行政院人事行政總處「政府行政機關辦公日曆表」裡不在週日的放假日。
 * 週六的節日也收進來，週休一日的團隊才會跳過它們。
 * 來源：https://www.dgpa.gov.tw/informationlist?uid=30 （116 年版公告於 115-05-21）
 * 每年人事總處公告下一年度的日曆表後，照同樣規則補上。
 */
export const TAIWAN_HOLIDAYS: readonly Holiday[] = [
  { date: '2026-12-25', name: '行憲紀念日' },
  { date: '2027-01-01', name: '開國紀念日' },
  { date: '2027-02-04', name: '除夕前一日' },
  { date: '2027-02-05', name: '除夕' },
  { date: '2027-02-06', name: '春節' },
  { date: '2027-02-08', name: '春節' },
  { date: '2027-02-09', name: '春節補假' },
  { date: '2027-02-10', name: '春節補假' },
  { date: '2027-03-01', name: '和平紀念日補假' },
  { date: '2027-04-05', name: '清明節' },
  { date: '2027-04-06', name: '兒童節補假' },
  { date: '2027-04-30', name: '勞動節補假' },
  { date: '2027-05-01', name: '勞動節' },
  { date: '2027-06-09', name: '端午節' },
  { date: '2027-09-15', name: '中秋節' },
  { date: '2027-09-28', name: '教師節' },
  { date: '2027-10-11', name: '國慶日補假' },
  { date: '2027-10-25', name: '臺灣光復節' },
  { date: '2027-12-24', name: '行憲紀念日補假' },
  { date: '2027-12-25', name: '行憲紀念日' },
  { date: '2027-12-31', name: '開國紀念日補假' },
]

/**
 * 公司共同的休假日，跟國定假日一起成為第一次使用時的預設排除日；「加入台灣國定假日」不會帶入。
 * 這是公開 repo：只寫日期與通用名稱，不寫活動的內部名稱。
 */
export const COMPANY_DAYS_OFF: readonly Holiday[] = [{ date: '2027-02-11', name: '公司活動日' }]
