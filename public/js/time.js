const seoul = (options) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', ...options });
const day = seoul({ month: 'long', day: 'numeric' });
const clock = seoul({ hour: 'numeric', minute: '2-digit', hour12: true });

export const postTime = (at) => `${day.format(at)} ${clock.format(at)}`;

// '12월 14일' 글을 오늘 보여도 되는지. 12월이 지나면 모두 보인다.
export function isPast(label, now) {
  const [, month, date] = label.match(/(\d+)월 (\d+)일/).map(Number);
  const parts = Object.fromEntries(seoul({ month: 'numeric', day: 'numeric' }).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  return parts.month !== month || parts.day >= date;
}
