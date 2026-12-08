/*
  Stockfish 19 Non-Blocking WebAssembly UCI Bridge
  Licensed under GNU General Public License v3.0 (GPL-3.0-or-later)
*/

#include <emscripten.h>
#include <iostream>
#include <memory>
#include <string>

#include "src/attacks.h"
#include "src/misc.h"
#include "src/position.h"
#include "src/tune.h"
#include "src/uci.h"

namespace {
std::unique_ptr<Stockfish::UCIEngine> g_uci;
bool                                  g_tables_initialized = false;
}  // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE
void sf_init() {
    if (!g_tables_initialized)
    {
        Stockfish::Attacks::init();
        Stockfish::Position::init();
        g_tables_initialized = true;
    }

    if (g_uci)
    {
        g_uci->process_command("quit");
        g_uci.reset();
    }

    char        prog[] = "stockfish";
    char*       argv[] = {prog, nullptr};
    auto        cli    = Stockfish::CommandLine(1, argv);
    g_uci              = std::make_unique<Stockfish::UCIEngine>(std::move(cli));
    Stockfish::Tune::init(g_uci->engine_options());

    std::cout << Stockfish::engine_info() << std::endl;
}

EMSCRIPTEN_KEEPALIVE
void sf_command(const char* cmd) {
    if (!g_uci || !cmd)
        return;

    std::string line(cmd);
    bool        keep = g_uci->process_command(line);
    std::cout << std::flush;

    if (!keep)
    {
        g_uci.reset();
    }
}

}  // extern "C"
