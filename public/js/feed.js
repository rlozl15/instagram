// 게임 시작 전부터 피드에 있는 일반 계정 게시물. 최신순이고, 토끼 게시물은 이 위에 올라간다.
// 계정과 날짜, 좋아요 수는 모두 지어낸 값이다. 오늘보다 뒤 날짜인 글은 숨긴다.

export const FEED = [
  { user: 'oneul.pizza', photos: ['pizza-1'], date: '12월 29일', likes: 48, caption: '루꼴라가 산처럼 쌓여 나왔다. 둘이서 한 판 순삭 🍕' },
  { user: 'byul.bit_', photos: ['star-1', 'star-2'], date: '12월 27일', likes: 126, caption: '고개를 들면 온통 별 ✨ 목 아픈 줄도 모르고 한참 봤다' },
  { user: 'nyang_newsroom', photos: ['cat-1', 'cat-2'], date: '12월 24일', likes: 203, caption: '속보) 오늘 고양이가 제일 높은 자리 차지함 🐈' },
  { user: 'lp.side_b', photos: ['record-1'], date: '12월 21일', likes: 87, caption: '캐럴은 역시 지직거리는 소리로 들어야 제맛' },
  { user: 'neon.after7', photos: ['neon-1'], date: '12월 18일', likes: 64, caption: '창문 너머로 본 겨울밤. 네온사인이 다 했다' },
  { user: 'book_and_bird', photos: ['bird-1'], date: '12월 14일', likes: 39, caption: '책갈피 대신 새 한 마리 🕊️' },
  { user: 'jeongwon.note', photos: ['garden-1'], date: '12월 9일', likes: 52, caption: '전구 아래 자리는 늘 만석. 다음엔 꼭 저기 앉아야지' },
  { user: 'noeul_picnic', photos: ['sunset-1'], date: '12월 3일', likes: 95, caption: '사진첩 정리하다 찾은 지난가을 노을. 벌써 그립다' },
];
