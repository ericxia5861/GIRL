const missions = [
  {
    id: 'rome',
    title: '罗马截击',
    english: 'ROME INTERCEPT',
    place: '意大利 · 罗马',
    mode: '特技截击',
    brief: '追上沿河滚动的雷球，撞击塔吊，让左侧铁块将它击入台伯河。',
    goal: '追逐雷球，抵达河岸塔吊',
    finalGoal: '驶入右侧标记，撞击塔吊',
    length: 1140,
    limit: 40,
    target: 0.61,
    movie: '速度与激情10',
    obstacles: [
      [145, 0],
      [247, -0.62],
      [364, 0.62],
      [472, 0],
      [585, -0.62],
      [707, 0.62],
      [830, 0],
    ],
  },
  {
    id: 'ice',
    title: '冰原突围',
    english: 'ARCTIC BREAKOUT',
    place: '俄罗斯 · 冰原',
    mode: '冰面飞跃',
    brief: '在追来的潜艇前穿过冰隙，借左侧冰坡加速飞越断层。',
    goal: '绕开裂冰，冲向断层',
    finalGoal: '对准左侧冰坡，加速至 180 km/h',
    length: 1310,
    limit: 44,
    target: -0.6,
    movie: '速度与激情8',
    obstacles: [
      [137, 0],
      [245, -0.64],
      [360, 0.65],
      [479, 0],
      [582, 0.6],
      [697, -0.61],
      [829, 0],
      [956, -0.61],
    ],
  },
  {
    id: 'havana',
    title: '哈瓦那竞速',
    english: 'HAVANA MILE',
    place: '古巴 · 哈瓦那',
    mode: '街头竞速',
    brief: '沿着海滨大道跑完一英里，在直道释放氮气，抢在对手前冲线。',
    goal: '抢在对手前完成一英里',
    finalGoal: '最后直道，加速冲线',
    length: 1609,
    limit: 50,
    movie: '速度与激情8',
    obstacles: [
      [175, 0],
      [307, -0.62],
      [431, 0.62],
      [563, 0],
      [691, 0.62],
      [831, -0.62],
      [978, 0],
      [1135, 0.62],
      [1280, -0.62],
    ],
  },
];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

class Race {
  constructor(mission) {
    this.m = mission;
    this.phase = 'countdown';
    this.countdown = 3;
    this.z = 0;
    this.lane = 0;
    this.steer = 0;
    this.speed = 0;
    this.elapsed = 0;
    this.fuel = 100;
    this.boosting = false;
    this.emptyTank = false;
    this.health = 3;
    this.hit = 0;
    this.next = 0;
    this.rival = 14;
    this.film = 0;
    this.outcome = '';
    this.reason = '';
  }

  fail(reason) {
    this.phase = 'result';
    this.outcome = 'loss';
    this.reason = reason;
    this.boosting = false;
  }

  step(dt, keys) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.phase = 'run';
        this.speed = 31;
      }
      return;
    }
    if (this.phase === 'film') {
      this.film += dt;
      if (this.film >= (this.m.id === 'rome' ? 5.4 : 2.7)) {
        this.phase = 'result';
        this.outcome = 'win';
      }
      return;
    }
    if (this.phase !== 'run') return;
    this.elapsed += dt;
    this.hit = Math.max(0, this.hit - dt);
    const direction = Number(!!keys.right) - Number(!!keys.left);
    const grip = this.m.id === 'ice' ? 3.1 : 9;
    this.steer += (direction - this.steer) * (1 - Math.exp(-dt * grip));
    this.lane = clamp(this.lane + this.steer * dt * 1.34, -0.95, 0.95);
    if (!keys.boost) this.emptyTank = false;
    this.boosting =
      keys.boost && !keys.brake && !this.emptyTank && this.fuel > 0;
    this.fuel = clamp(this.fuel + dt * (this.boosting ? -29 : 10), 0, 100);
    if (this.fuel <= 0) this.emptyTank = true;
    const targetSpeed = keys.brake
      ? 23
      : this.boosting
        ? 77
        : keys.gas
          ? 58
          : 43;
    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-dt * 1.5));
    this.z += this.speed * dt;
    this.rival += (50 + 3 * Math.sin(this.elapsed * 0.43)) * dt;

    while (
      this.next < this.m.obstacles.length &&
      this.z >= this.m.obstacles[this.next][0]
    ) {
      const [, x] = this.m.obstacles[this.next++];
      if (Math.abs(this.lane - x) < 0.28) {
        this.health--;
        this.speed *= 0.46;
        this.hit = 1;
      }
    }
    if (this.health <= 0)
      return this.fail('车况耗尽。提前转向，绕开前方障碍。');
    if (this.elapsed >= this.m.limit)
      return this.fail('行动超时。长按加速，在直道使用氮气。');
    if (
      this.m.id === 'havana' &&
      this.rival >= this.m.length &&
      this.rival > this.z
    ) {
      return this.fail('对手先冲过了终点。长按加速，抓住直道释放氮气。');
    }
    if (this.z < this.m.length) return;
    this.z = this.m.length;
    if (
      this.m.target !== undefined &&
      Math.abs(this.lane - this.m.target) > 0.31
    ) {
      return this.fail(
        this.m.id === 'rome'
          ? '错过了塔吊。最后 280 米驶入右侧黄色引导线。'
          : '错过了冰坡。最后 280 米驶入左侧黄色引导线。',
      );
    }
    if (this.m.id === 'ice' && this.speed < 50)
      return this.fail('起跳速度不足。上坡前按住加速或氮气，达到 180 km/h。');
    this.phase = 'film';
    this.boosting = false;
  }

  get cue() {
    if (this.phase === 'countdown')
      return String(Math.max(1, Math.ceil(this.countdown)));
    if (this.phase === 'film') {
      if (this.m.id === 'rome')
        return this.film < 1.05
          ? '飞跃撞击塔吊'
          : this.film < 2.28
            ? '回转加速 · 铁块摆出'
            : this.film < 3.55
              ? '铁块击中雷球'
              : '雷球坠入台伯河';
      return this.m.id === 'ice' ? '飞越冰隙' : '第一名冲线';
    }
    if (this.hit > 0.45) return '碰撞！';
    if (this.elapsed < 1) return '出发！';
    if (this.m.length - this.z < 280 && this.m.length - this.z > 212) {
      return this.m.id === 'rome'
        ? '塔吊在右侧　→'
        : this.m.id === 'ice'
          ? '←　冰坡在左侧'
          : '最后冲刺';
    }
    return '';
  }
}
