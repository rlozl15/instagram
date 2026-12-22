// 이 휴대폰에만 남는 기록(수첩, 아직 못 보낸 댓글과 좋아요). 저장소를 못 쓰는 환경에서도 화면은 동작한다.
const empty = () => ({ drafts: [], bags: {}, likes: {}, digits: {}, storySeen: 0, dmSeen: false });

// 한 휴대폰에서 세 사람의 화면을 번갈아 열어도 섞이지 않게 사람마다 따로 남긴다.
export function openSave(gameId, role) {
  const key = `urabbit:${gameId}:${role}`;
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
