// 두 브라우저를 직접 잇는다. 서로를 찾을 때만 PeerJS의 공개 중계 서버를 쓴다.
// 방을 만든 쪽은 방 이름으로 기다리고, 링크를 받은 쪽이 찾아온다. 끊기면 링크를 받은 쪽이 다시 건다.
const PREFIX = "chesstrial-";
const TICK = 3000;
const SILENCE = 12000; // 이만큼 소식이 없으면 끊긴 것으로 본다.
const ATTEMPT = 15000; // 연결 시도 한 번의 제한 시간

export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("");

export class Link {
  // onStatus: "connecting"(중계 서버 연결 중) · "waiting"(상대를 기다림) · "absent"(방을 못 찾음) · "open" · "lost" · "full"
  constructor({ room, host, token, onStatus, onMessage }) {
    Object.assign(this, { room, host, token, onStatus, onMessage });
    this.status = "";
    this.wake = () => document.visibilityState === "visible" && this.tick();
    document.addEventListener("visibilitychange", this.wake);
    addEventListener("online", this.wake);
    this.timer = setInterval(() => this.tick(), TICK);
    this.lastTick = Date.now();
    this.report("connecting");
    import("peerjs").then(
      ({ Peer }) => {
        this.Peer = Peer;
        this.tick();
      },
      () => this.report("failed"),
    );
  }
  report(status) {
    if (this.closed || this.status === status) return;
    this.status = status;
    this.onStatus(status);
  }
  send(message) {
    if (this.conn?.open) this.conn.send(message);
  }
  close() {
    this.closed = true;
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.wake);
    removeEventListener("online", this.wake);
    // 마지막 메시지가 나갈 시간을 준다.
    setTimeout(() => this.peer?.destroy(), 400);
  }

  // 휴대폰이 화면을 재우면 연결이 조용히 끊기므로, 주기적으로 그리고 화면이 돌아올 때 확인한다.
  tick() {
    if (this.closed || !this.Peer) return;
    const now = Date.now();
    // 이 기기가 잠들었던 시간은 상대의 침묵으로 세지 않는다.
    if (now - this.lastTick > 2 * TICK) this.heard = this.started = now;
    this.lastTick = now;
    if (this.conn) {
      if (now - this.heard > SILENCE) this.drop(this.conn);
      else this.send({ type: "ping" });
    }
    const { peer } = this;
    if (!peer || peer.destroyed) {
      if (this.host || !this.conn) this.open();
    } else if (!peer.open && !peer.disconnected) {
      if (now - this.started > ATTEMPT) peer.destroy();
    } else if (this.host) {
      if (peer.disconnected) peer.reconnect();
    } else if (!this.conn && now - this.started > ATTEMPT) peer.destroy();
  }
  open() {
    this.started = Date.now();
    const peer = (this.peer = this.host ? new this.Peer(PREFIX + this.room) : new this.Peer());
    peer.on("open", () => {
      if (this.host) {
        if (!this.conn && this.status !== "lost") this.report("waiting");
      } else this.attach(peer.connect(PREFIX + this.room, { reliable: true }));
    });
    peer.on("connection", (conn) => this.attach(conn));
    peer.on("error", (error) => {
      if (error.type === "peer-unavailable") {
        if (this.status !== "lost") this.report("absent");
        peer.destroy();
      }
    });
  }
  attach(conn) {
    conn.on("open", () => !this.host && conn.send({ type: "hello", token: this.token }));
    conn.on("data", (message) => {
      if (this.closed || !message || typeof message !== "object") return;
      if (conn !== this.conn) {
        if (!this.accept(conn, message)) return;
      }
      this.heard = Date.now();
      if (message.type !== "ping" && message.type !== "hello") this.onMessage(message);
    });
    conn.on("close", () => this.drop(conn));
  }
  // 첫 메시지로 상대를 확인한다.
  accept(conn, message) {
    if (this.host) {
      if (message.type !== "hello") return false;
      // 같은 상대가 다시 걸면 바꾸고, 자리가 차 있으면 거절한다.
      if (this.conn && message.token !== this.guest) {
        conn.send({ type: "full" });
        setTimeout(() => conn.close(), 1000);
        return false;
      }
      this.guest = message.token;
    } else if (message.type === "full") {
      this.report("full");
      this.close();
      return false;
    }
    const old = this.conn;
    this.conn = conn;
    this.heard = Date.now();
    old?.close();
    this.status = "";
    this.report("open");
    return true;
  }
  drop(conn) {
    if (conn !== this.conn || !conn) return;
    this.conn = null;
    conn.close();
    if (!this.host) this.peer?.destroy();
    this.report("lost");
  }
}
