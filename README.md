# 琴房

手机上用的吉他练习页：节拍、乐谱、指板。没有账号。练习内容留在这台浏览器里（`localStorage` 键 `qinfang-v1`），麦克风只在本机听音，不上传。

正在用的地址：https://sunmmyuan.github.io/guitar-tempo/

代码在 https://github.com/sunmmyuan/guitar-tempo 。仓库需要保持公开，免费账号把仓库改成私有后，上面的网页会被撤掉。

## 现状

- 节拍播放的是木鱼录音。强拍、普通拍、细分各一段，节奏靠敲击的间隔；音量可调，也能静音。
- 乐谱和节拍共用拍号。乐谱页右上角「保存」可以导出图片或 PDF。乐谱播放和换和弦前会先数一小节预备拍。
- 指板练习、听音都在网页里完成，换浏览器或清掉站点数据后，原来的练习记录不会跟着走。
- 可以「添加到主屏幕」当小应用用；打开过一次后，断网也能继续练习。

## 部署

推到 `main` 会走 `.github/workflows/pages.yml`：安装依赖、执行 `npm run build`，再把 `dist/` 发到 GitHub Pages。

仓库设置里，Pages 的 Source 要选 **GitHub Actions**。发布完成后的地址就是上面的手机链接。手机上如果还是旧页面，刷新一次。

本机查看：

```bash
npm install
npm run dev
```

打开 http://127.0.0.1:5173/ 。构建结果在 `dist/`，页面使用相对路径，也可以把整个 `dist` 放到自己的静态网站根目录。
