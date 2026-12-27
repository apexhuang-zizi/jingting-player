# 静听 · 免版权音乐播放器（纯网页版）

一个纯网页，没有后台。手机和电脑的浏览器都能打开，安卓上能加到主屏幕。
音乐从 Jamendo 拉（现在录音室录的免版权音乐），播放用高音质格式；带 lofi、noise、vinyl 等标签的歌不推。
第一次打开时贴上 Jamendo 的 Key，它只存在这台设备的浏览器里。喜欢、跳过、听完的记录也存在这台设备里。

## 第 1 步：申请 Jamendo 的 Key（免费）
打开 https://devportal.jamendo.com ，注册并登录，新建一个应用（用途写个人非商用），复制它的 Client ID。先留着，等网页打开后再贴。

## 第 2 步：上线（GitHub Pages）
代码在 GitHub 仓库 apexhuang-zizi/jingting-player，用 GitHub Pages 上线，网址是 https://apexhuang-zizi.github.io/jingting-player/ 。
以后改了文件，推到这个仓库的 main 分支，网页过一两分钟就会自动更新。

## 第 3 步：打开并贴 Key
- 手机用 Chrome 打开上面的网址，贴上 Client ID，点保存，就能听了。
- 想像 App 一样用：Chrome 右上角 ⋮ → 添加到主屏幕。
- 电脑上打开同一个网址，也要贴一次 Key。

## 自然音效
- 分三组：自然（下雨、海浪、鸟鸣、风声、溪水、远处雷雨、夏夜虫鸣）、生活（篝火噼啪、火车车厢、风扇声、猫咪呼噜）、噪音（白噪音、粉红噪音、棕色噪音）。
- 自然和生活是 Freesound 的真实录音，只用 CC0 和 CC-BY（署名）授权、一分钟以上的，按下载量排序。不喜欢就点“换一段”，喜欢就点 ♡，收藏的录音在“我喜欢的”里的“音效”组。
- 噪音由浏览器生成，不用 Key，也不用联网。
- 用真实录音要先贴 Freesound 的 Key：在 freesound.org 注册，打开 freesound.org/apiv2/apply 新建凭证，复制 Client secret/Api key。
- 可以同时开几种，每种单独调音量。循环时两段交替淡入淡出，没有停顿；锁屏后照样循环。
- 定时关闭（15、30、60 分钟）会让音乐和音效一起慢慢变小再停。通知栏和锁屏上能暂停和继续。

## 手机上用
- 页面按手机宽度排版，按钮都够大。安卓返回键会回到上一页。
- Chrome 菜单 ⋮ → 添加到主屏幕，就能像 App 一样打开。

## 说明
- 手机和电脑的喜欢记录不同步。以后想同步，可以再接 Supabase。
- 设置里可以换 Key，或者复制喜欢和跳过的记录。
- Jamendo 条款：非商用免费；要标明音乐人和 Jamendo，每首歌链到它在 Jamendo 的页面（播放条上的音乐人名字就是这个链接）。
- 测试：`node tests/run-tests.js`。
