// Prevents an extra console window on Windows in release AND debug GUI runs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    heyclicky_lib::run()
}
