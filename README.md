> 🌐 **GitHub Pages：** <https://markjinli.github.io/mltzao-diy-scraper/>

# mltzao DIY 主机配置筛选器

筛选 [mltzao.com](https://mltzao.com) 提供的 DIY 主机配置，按 **CPU / 显卡 / 内存** 三维交叉过滤，查看各游戏的帧数表现。

## 🌐 在线使用

👉 **https://markjinli.github.io/mltzao-diy-scraper/**

打开后选 CPU / 显卡 / 内存 三项配置，下方实时显示匹配的所有游戏及帧数（画质模式 / 性能模式 × 1080P / 2K / 4K）。

> 灰色按钮 = 当前组合下无匹配行；点击灰色按钮会**清空其他两个维度**（单维操作）。若选完两维后第三维只剩 1 个有效选项，会自动补全出结果。

## 📁 仓库内容

```
build_html.mjs   # 把 data/all.json 打包成单文件 index.html
scrape.mjs       # 从 mltzao.com 抓取数据
report.mjs       # 数据摘要报告
data/
  all.json       # 抓取后合并的完整数据（7MB，build_html.mjs 的输入）
  *.json         # 每个游戏的原始抓取数据
index.html       # 构建产物（GitHub Pages 服务这个文件）
```

## 🔄 重新构建

```bash
node build_html.mjs     # 读取 data/all.json → 写出 index.html
```

需要 Node 18+。

## 🛠️ 数据抓取

```bash
node scrape.mjs         # 抓取所有游戏的最新配置
node build_html.mjs     # 重新生成 index.html
```

## 📜 License

MIT
