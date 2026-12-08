fn main() {
    // 图标被打进 lib 的上下文（macOS 开发态 Dock 图标直接读 icns），
    // tauri-build 默认不跟踪 bundle 图标，替换 icons/ 后必须让构建脚本重跑。
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
