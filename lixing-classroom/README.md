# IG1.5 砺行班教室主页

砺以明志，行向无界。

[打开教室大屏](https://ding0180.github.io/math-feedback-studio/lixing-classroom/) · [教师后台](https://ding0180.github.io/math-feedback-studio/lixing-classroom/manage/) · [宽屏预览](https://ding0180.github.io/math-feedback-studio/lixing-classroom/preview.html)

## 更新班务

在自己的电脑上打开教师后台，按登录页提示授权 GitHub 仓库写入。在「班级内容」选择日期或每周模板，即可更新课程、分任课老师的作业、逐条通知、值日名单和服装。每周的五位值日生从周一开始生效。「主页排版」可以预览并发布三栏的顺序和宽度。

后台通过一次 GitHub 提交发布修改。班务保存到 [data/classroom.json](data/classroom.json)，排版保存到 [data/layout.json](data/layout.json)，可在仓库的提交记录中查看历史版本。GitHub Pages 部署完成后，打开的大屏会在后续自动同步时读取新版本。

## 课堂展示

- 按北京时间显示本节课与之后两节课。换节时课表自动定位。
- 首页完整展示当天作业。放大后可按学科和任课教师筛选。
- 最新添加的通知在上方。点击一张卡片可以阅读这条通知的全文。
- 底部显示本周值日生和当天服装。

初始内容为标注的示例。页面与数据文件公开可读，教师可使用适合公开展示的称呼。GitHub Pages 版的教师入口用于编辑班务；手机扫码领取六位解锁码需要另行部署 Node.js 服务。
