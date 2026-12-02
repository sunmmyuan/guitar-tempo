# 琴房

手机上用的吉他练习页：节拍器、简短乐谱、指板听音。没有账号，数据留在这台浏览器里。

## 构建

```bash
cd /mnt/pfs_l2/jieti_team/CV/smy/projects/type_vision
npm install
npm run build
```

构建结果在 `dist/`。把整个 `dist` 拷走即可，页面使用相对路径。

## 打开

麦克风和节拍声都要求网页走 http 或 https，不能双击本地文件打开。

临时查看：

```bash
cd dist
python -m http.server 8080
```

公网部署时，把网站根目录指到 `dist`。Nginx 示例：

```nginx
server {
    listen 80;
    root /var/www/qinfang;
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

对外给别人用时请加 HTTPS，手机浏览器才会把麦克风交给网页。

## 备份

右上角「备份」可以导出 `qinfang.json`，换浏览器或换机器时再导入。
