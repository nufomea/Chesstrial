// Dolus 3 엔진을 브라우저에서 부르기 위한 얇은 연결 코드. 엔진 소스는 고치지 않는다.
#include <emscripten.h>

#include <cmath>
#include <sstream>

#include "game/notation.h"
#include "search/threads.h"

using namespace dolus;

// 반복마다 { 깊이, 차례 기준 점수, 메이트까지 남은 수(없으면 0), 최선 수순(공백으로 나눈 UCI 수) }를 알린다.
EM_JS(void, report, (int depth, int cp, int mate, const char* pv), { Module.onDepth?.(depth, cp, mate, UTF8ToString(pv)); });

// 차선수의 { 차례 기준 점수, 메이트까지 남은 수, 수 }를 알린다.
EM_JS(void, report_second, (int cp, int mate, const char* move), { Module.onSecond?.(cp, mate, UTF8ToString(move)); });

// 한눈에 본 { 차례 기준 점수, 메이트까지 남은 수, 수, 1수만 읽었을 때의 수 }를 알린다.
EM_JS(void, report_glance, (int cp, int mate, const char* move, const char* instant), { Module.onGlance?.(cp, mate, UTF8ToString(move), UTF8ToString(instant)); });

static int mate_of(core::Value v) {
    if (v >= core::MATE_IN_MAX_PLY) return (core::VALUE_MATE - v + 1) / 2;
    if (v <= core::MATED_IN_MAX_PLY) return -((core::VALUE_MATE + v + 1) / 2);
    return 0;
}
// 차선수를 읽으려면 탐색을 마친 Worker가 필요해 Engine 대신 ThreadPool을 기본 설정으로 쓴다.
static search::ThreadPool& pool() {
    static search::TranspositionTable tt;
    static search::ThreadPool p(tt);
    static const bool started = (tt.resize(search::EngineOptions().hash_mb), p.seed_rng(0), true);
    (void)started;
    return p;
}

// 얕게만 읽는다. 앞서 깊이 읽은 기억이 섞이지 않도록 따로 둔 작은 전치표를 매번 비우고 쓴다.
static void glance(const char* fen, const std::vector<core::Move>& list) {
    static search::TranspositionTable tt;
    static search::ThreadPool p(tt);
    static const bool started = (tt.resize(1), true);
    (void)started;
    tt.clear();
    p.main().clear_history();
    search::SearchLimits limits;
    limits.depth = 3;
    std::string instant;
    const auto r = p.go(fen, list, limits, {}, [&](const search::IterationInfo& it) {
        if (it.depth == 1 && it.bound == core::BOUND_EXACT && !it.pv.empty()) instant = game::to_uci(it.pv[0]);
    }, {});
    if (r.ok && r.best != core::MOVE_NONE)
        report_glance(r.score_stm, mate_of(r.score_stm), game::to_uci(r.best).c_str(), instant.c_str());
}

// 최선수를 뺀 수 가운데 가장 높은 점수를 얕은 깊이부터 다시 읽는다. ms 안에 끝난 가장 깊은 결과를 알린다(0은 제한 없음).
static void find_second(core::Move best, core::Value top, int ms) {
    search::Worker& w = pool().main();
    std::vector<std::pair<core::Value, core::Move>> rest;
    for (const search::RootMove& rm : w.root_moves())
        if (rm.move != best) rest.push_back({0, rm.move});
    if (rest.empty()) return;
    const int64_t deadline = ms ? w.elapsed_ms() + ms : 0;
    core::Move second = core::MOVE_NONE;
    core::Value score = 0;
    const int last = std::max(1, w.completed_depth() - 1);
    for (int depth = 1; depth <= last; ++depth) {
        core::Value high = -core::VALUE_INF;
        core::Move move = core::MOVE_NONE;
        bool ok = true;
        for (auto& [v, m] : rest) {
            // 지금까지의 차선보다 높은 점수만 정확히 잰다. 최선수보다 높게 나오면 최선수와 같다고 본다.
            v = w.verify_root_move(m, high, core::VALUE_INF, depth, 0, deadline, ok);
            if (!ok) break;
            if (v > high) high = v, move = m;
        }
        if (!ok) break;
        second = move;
        score = std::min(high, top);
        std::stable_sort(rest.begin(), rest.end(), [&](const auto& a, const auto& b) {
            return (a.second == move) != (b.second == move) ? a.second == move : a.first > b.first;
        });
    }
    if (second != core::MOVE_NONE) report_second(score, mate_of(score), game::to_uci(second).c_str());
}

extern "C" {
EMSCRIPTEN_KEEPALIVE int load(const uint8_t* data, int size) {
    core::init();
    auto net = std::make_shared<eval::Network>();
    if (!eval::deserialize(std::vector<uint8_t>(data, data + size), *net)) return 0;
    eval::set_network(net, "cmp3-h256");
    pool().main().eval_context().sync_network();
    return eval::eval_ready(pool().main().eval_context());
}
// fen에서 moves(공백으로 나눈 UCI 수)를 둔 국면을 탐색하고 고른 수를 돌려준다. 0은 제한 없음이다.
// margin: 최선수보다 이만큼(cp)까지 못한 수도 무작위로 고른다.
// second: 차선수를 읽는 데 더 쓸 시간(ms). 0은 제한 없음, 음수는 읽지 않음이다.
EMSCRIPTEN_KEEPALIVE const char* go(const char* fen, const char* moves, int ms, int depth, int margin, int second) {
    static std::string best;
    core::Position pos;
    std::vector<core::StateInfo> states(2048);
    best.clear();
    if (!pos.set(fen, states[0])) return best.c_str();
    std::vector<core::Move> list;
    std::istringstream in(moves);
    for (std::string text; in >> text && list.size() + 1 < states.size();) {
        const core::Move m = game::from_uci(pos, text);
        if (m == core::MOVE_NONE) return best.c_str();
        pos.do_move(m, states[list.size() + 1]);
        list.push_back(m);
    }
    if (second >= 0) glance(fen, list);
    search::SelectionPolicy policy;
    policy.random_margin_cp = margin;
    search::SearchLimits limits;
    limits.time_ms = ms;
    limits.depth = depth;
    const auto result = pool().go(fen, list, limits, policy, [](const search::IterationInfo& it) {
        if (it.bound != core::BOUND_EXACT) return;
        std::string pv;
        for (const core::Move m : it.pv) pv += (pv.empty() ? "" : " ") + game::to_uci(m);
        report(it.depth, it.score_stm, mate_of(it.score_stm), pv.c_str());
    }, {});
    if (!result.ok || result.best == core::MOVE_NONE) return best.c_str();
    best = game::to_uci(result.best);
    if (second >= 0) find_second(result.best, result.score_stm, second);
    return best.c_str();
}
}
