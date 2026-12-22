// 이 휴대폰에만 남는 기록(댓글, 좋아요, 수첩). 저장소를 못 쓰는 환경에서도 화면은 동작한다.
const empty = () => ({ comments: {}, bags: {}, hints: {}, likes: {}, digits: {}, caught: {}, storySeen: 0, dmSeen: false, codeTries: 0 });

export function openSave(gameId) {
  const key = `urabbit:${gameId}`;
  let data = empty();
  try {
    data = { ...data, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    // 저장된 기록이 없거나 깨졌으면 새로 시작한다.
  }
  return {
    data,
    commit() {
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch {
        // 저장 공간을 쓸 수 없으면 화면에만 남긴다.
      }
    },
  };
}

// 여러 답글을 섞어서, 다 쓰기 전에는 같은 말이 나오지 않게 꺼낸다.
export function draw(bags, name, lines) {
  if (!bags[name]?.length) {
    const order = lines.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    bags[name] = order;
  }
  return lines[bags[name].pop()];
}
