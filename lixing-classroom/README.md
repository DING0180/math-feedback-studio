# IG1.5 砺行班教室主页

砺以明志，行向无界。

[打开教室大屏](https://ding0180.github.io/math-feedback-studio/lixing-classroom/) · [管理员后台](https://ding0180.github.io/math-feedback-studio/lixing-classroom/manage/) · [科任教师作业台](https://ding0180.github.io/math-feedback-studio/lixing-classroom/staff/) · [宽屏预览](https://ding0180.github.io/math-feedback-studio/lixing-classroom/preview.html)

## 更新班务

在自己的电脑上打开管理员后台，使用仓库管理员身份登录。在「班级内容」选择日期或每周模板，即可更新课程、分任课老师的作业、逐条通知、值日名单和服装。每周的五位值日生从周一开始生效。「主页排版」可以预览并发布三栏的顺序和宽度。

后台通过一次 GitHub 提交发布修改。班务保存到 [data/classroom.json](data/classroom.json)，排版保存到 [data/layout.json](data/layout.json)，可在仓库的提交记录中查看历史版本。GitHub Pages 部署完成后，打开的大屏会在后续自动同步时读取新版本。

## 科任老师布置作业

管理员先在[任课教师名单](https://ding0180.github.io/math-feedback-studio/lixing-classroom/manage/teachers/)登记老师的 GitHub 用户名、展示名和任教学科。只需登记身份，请保留老师的普通 GitHub 用户权限。

可以从名单复制老师的个人链接，打开时会预选该老师；也可以把[科任教师作业台](https://ding0180.github.io/math-feedback-studio/lixing-classroom/staff/)发给任课老师。选择本人、日期和学科，填写作业，前往 GitHub 并使用登记的账号确认提交。作业内容会成为此公开仓库的 Issue，请只填写适合全班公开展示的材料。编写作业和分配管理员权限使用不同入口。

大屏按 GitHub 提供的发布人身份和管理员登记的学科匹配当天作业，按任课教师分别展示。重新发布同一天同一科的作业会替换该老师上一份，保留其他老师的作业。作业经 GitHub 索引后，在大屏下一次同步时出现。大屏每三分钟检查一次科任作业。腾讯云自托管版可使用校方教师账号和密码直接发布。

## 课堂展示

- 按北京时间显示本节课与之后两节课。换节时课表自动定位。
- 点「今日作业」右上角的「放大」，每次都会打开当天全部作业，可再按学科和任课老师筛选。
- 重要通知用左右滑动的大卡片展示，下方彩色标题索引可上下浏览。点标题定位，点卡片读全文。当天通知排在最前，已发布的按日通知保留在往期列表中。
- 底部显示本周值日生和当天服装。

初始内容为标注的示例。页面与数据文件公开可读，教师可使用适合公开展示的称呼。手机扫码领取六位授课码请使用自托管的 Node.js 服务。
