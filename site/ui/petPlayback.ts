type Scene = { id: string; duration: number; opening: readonly [number, number] };

export function petPlayback<T extends Scene>(scenes: readonly T[], page: string) {
  const key = "atlas-pet-opening:" + page;
  let previous = "";
  try { previous = sessionStorage.getItem(key) ?? ""; } catch { /* 隐私模式下只在本次播放内去重。 */ }
  let remaining: T[] = [];
  let current: T;
  let start = 0;
  let visit = Math.floor(Math.random() * 60);

  function choose() {
    if (!remaining.length) remaining = [...scenes];
    const available = remaining.filter(scene => scene.id !== previous);
    const scene = available[Math.floor(Math.random() * available.length)];
    remaining.splice(remaining.indexOf(scene), 1);
    previous = scene.id;
    return scene;
  }

  return (elapsed: number) => {
    if (!current) {
      current = choose();
      const [from, to] = current.opening;
      start = -(from + Math.random() * (to - from));
      try { sessionStorage.setItem(key, current.id); } catch { /* 无持久存储时仍可播放。 */ }
    }
    while (elapsed - start >= current.duration) {
      start += current.duration;
      current = choose();
      visit++;
    }
    return { scene: current, age: elapsed - start, visit };
  };
}
