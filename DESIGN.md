---
name: 家里吃
description: 微信小程序里的家庭点菜单
colors:
  mast: "#ffda68"
  primary: "#ffd049"
  ink: "#30241c"
  muted: "#706960"
  base: "#f8f6ef"
  paper: "#ffffff"
  field: "#f6f5f1"
  cart: "#34281f"
  checked: "#378354"
  hint: "#fff6d9"
typography:
  display:
    fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif'
    fontSize: "60rpx"
    fontWeight: 900
    lineHeight: 1.25
  title:
    fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif'
    fontSize: "32rpx"
    fontWeight: 700
    lineHeight: 1.38
  body:
    fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif'
    fontSize: "28rpx"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif'
    fontSize: "25rpx"
    fontWeight: 400
    lineHeight: 1.45
  action:
    fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif'
    fontSize: "31rpx"
    fontWeight: 700
    lineHeight: 1.45
rounded:
  field: "20rpx"
  compact: "22rpx"
  button: "26rpx"
  paper: "30rpx"
  cart: "32rpx"
spacing:
  row: "16rpx"
  dish: "20rpx"
  gutter: "28rpx"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.button}"
    padding: "24rpx 30rpx"
  button-upload:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.button}"
    width: "242rpx"
    padding: "14rpx 0"
  input:
    backgroundColor: "{colors.field}"
    rounded: "{rounded.field}"
    height: "92rpx"
    padding: "0 24rpx"
  meal-picker:
    backgroundColor: "{colors.paper}"
    height: "110rpx"
    padding: "0 26rpx"
  receipt:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.paper}"
    padding: "0 28rpx"
  cart:
    backgroundColor: "{colors.cart}"
    textColor: "{colors.paper}"
    rounded: "{rounded.cart}"
    padding: "10rpx 10rpx 10rpx 32rpx"
---

# 家里吃设计规范

## Overview

**Creative North Star: "家里的点菜单"**

家人打开「家里吃」，先看这一餐点了什么。暖黄页头配猫咪大厨，白色点菜单把菜照、菜名和大厨的决定排在同一行。

点菜时收起大插画，给照片和分类留位置。选菜、提交点单、确认菜单分开呈现，让家人和大厨都知道下一步能做什么。

**Key Characteristics**

- 早午晚用日出、太阳、月亮配文字。
- 一餐共用一张白底小票，虚线分隔抬头和操作区。

## Colors

暖黄铺页头和当前日期，蛋黄标出提交与确认。米白衬纸白，深棕写菜名，灰棕写人数和说明。菜叶绿标记选中，浅黄承载家人留言。

## Typography

优先使用苹方，回退到微软雅黑和系统无衬线字体。页标题最醒目，点菜页缩至 50rpx。菜名加粗，说明换行置于其下。

## Layout

按 750rpx 设计，正文左右各留 28rpx。点菜页左侧分类宽 152rpx，右侧菜图为 180rpx 正方形，小票缩图为 122rpx。底部为导航和安全区留白，点菜列表另留购物栏空间。屏宽不超过 360px 时，常用说明文字采用 12px。

## Elevation & Depth

小票内用细线分行。购物栏用棕色柔影浮在底部导航上方。编辑与提交面板从底部展开，背景加暗，面板最高占屏高的 90%。

## Shapes

小票和按钮用圆角矩形。缩略图裁成圆角方形，选菜控件用圆形。主按钮和选菜控件的点击高度至少为 44px。

## Components

- 餐次栏在当前餐次下画一笔斜黄线，右侧单独切换今天和明天。
- 首页小票列出已点菜品。大厨可切换「要做」与「不做」，再点「确认菜单」。确认后用浅绿底列出最终菜单。
- 点菜页用左侧黄线标出当前分类。选中时黄底加号变为绿底对勾，购物栏显示道数与提交状态。
- 厨房页头用深棕按钮直达「上传菜品」。照片可选，菜名必填，选好分类后点「保存并上架」。

## Do's and Don'ts

- 用加号、对勾和文字区分选择与提交。
- 无照片时用锅具插画占位。

- 不要把每道菜拆成带阴影的独立卡片。
- 不要用颜色单独表示餐次或选菜状态。
