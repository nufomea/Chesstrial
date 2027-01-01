// Dolus 3 엔진을 브라우저에서 부르기 위한 얇은 연결 코드. 엔진 소스는 고치지 않는다.
#include <emscripten.h>

#include <cmath>
#include <sstream>

#include "game/notation.h"
#include "search/engine.h"

using namespace dolus;

// 반복마다 { 깊이, 차례 기준 점수, 메이트까지 남은 수(없으면 0), 최선 수순(공백으로 나눈 UCI 수) }를 알린다.
EM_JS(void, report, (int depth, int cp, int mate, const char* pv), { Module.onDepth?.(depth, cp, mate, UTF8ToString(pv)); });

static int mate_of(core::Value v) {
    if (v >= core::MATE_IN_MAX_PLY) return (core::VALUE_MATE - v + 1) / 2;
    if (v <= core::MATED_IN_MAX_PLY) return -((core::VALUE_MATE + v + 1) / 2);
    return 0;
}
static search::Engine& engine() {
    static search::Engine e;
    return e;
}

extern "C" {
EMSCRIPTEN_KEEPALIVE int load(const uint8_t* data, int size) {
    core::init();
    auto net = std::make_shared<eval::Network>();
    if (!eval::deserialize(std::vector<uint8_t>(data, data + size), *net)) return 0;
    eval::set_network(net, "cmp3-h256");
    return engine().ready();
}
// fen에서 moves(공백으로 나눈 UCI 수)를 둔 국면을 탐색하고 고른 수를 돌려준다. 0은 제한 없음이다.
// margin: 최선수보다 이만큼(cp)까지 못한 수도 무작위로 고른다.
EMSCRIPTEN_KEEPALIVE const char* go(const char* fen, const char* moves, int ms, int depth, int margin) {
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
    search::EngineOptions options = engine().options();
    options.selection.random_margin_cp = margin;
    engine().set_options(options);
    search::SearchLimits limits;
    limits.time_ms = ms;
    limits.depth = depth;
    const auto result = engine().go(fen, list, limits, [](const search::IterationInfo& it) {
        if (it.bound != core::BOUND_EXACT) return;
        std::string pv;
        for (const core::Move m : it.pv) pv += (pv.empty() ? "" : " ") + game::to_uci(m);
        report(it.depth, it.score_stm, mate_of(it.score_stm), pv.c_str());
    });
    if (result.ok && result.best != core::MOVE_NONE) best = game::to_uci(result.best);
    return best.c_str();
}
}
