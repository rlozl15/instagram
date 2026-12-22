const seoul = (options) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', ...options });
const day = seoul({ month: 'long', day: 'numeric' });
const clock = seoul({ hour: 'numeric', minute: '2-digit', hour12: true });

export const fullTime = (at) => `${day.format(at)} ${clock.format(at)}`;

// 올라온 날에는 '5분 전', 한국 날짜가 바뀌면 '12월 31일'
export function postTime(at, now) {
  if (day.format(at) !== day.format(now)) return day.format(at);
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return '방금 전';
  return minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`;
}

// '12월 14일' 글을 오늘 보여도 되는지. 12월이 지나면 모두 보인다.
export function isPast(label, now) {
  const [, month, date] = label.match(/(\d+)월 (\d+)일/).map(Number);
  const parts = Object.fromEntries(seoul({ month: 'numeric', day: 'numeric' }).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  return parts.month !== month || parts.day >= date;
}
