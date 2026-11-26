# Milewatch · 里程雷达

个人里程奖励机票搜索与航线关注工具。中文界面、零运行依赖，可在自己的常开设备上运行。

**公开体验：** https://milewatch-personal-rc-1125.jamesbonds520.chatgpt.site （无需登录）

**状态：可用 MVP。公开站提供模拟余票演示与自带数据导入，不提供真实航司库存。** 不隶属于 Seats.aero 或任何航司。

## 功能

- 机场、日期区间、里程计划、舱位、里程上限、座位数、直飞筛选。
- 里程、日期、座位排序，详情中显示税费和采集时间。
- 保存/移除关注、查看匹配、CSV 导出、JSON 数据导入、关注备份。
- 公开静态版：关注与导入数据仅存于当前浏览器，无账号，无追踪。
- 自托管 Node 服务：拉取授权 JSON 数据源、持久化关注、自动轮询、去重命中记录、故障时保留快照。
- Docker Compose 支持常驻运行与自动重启。MIT 开源，无内置付费服务。

## 自托管

需要 Node.js 22+，或 Docker / Docker Compose。无需 npm install。

```sh
git clone https://github.com/Jameslovecs/milewatch.git
cd milewatch
cp .env.example .env
npm start
```

打开 http://127.0.0.1:4173。`npm start` 默认是演示模式，不读取 `.env`；带配置启动请用：

```sh
node --env-file=.env server.mjs
```

或 Docker（会读取 `.env`）：

```sh
docker compose up -d --build
docker compose logs -f
```

服务默认每 15 分钟检查一次；网页关闭后仍继续。机器必须保持运行，休眠期间不会执行。Docker 使用具名 volume 保存状态；普通 Node 使用 `data/state.json`。停止用 `docker compose down`；不要添加 `-v`，否则会删除数据卷。

默认仅监听本机。若需在公网部署个人实例，请先在 `.env` 设置强 `BASIC_AUTH_PASSWORD`，再使用 HTTPS 反向代理。不要把共享的个人后端不加认证地公开：该后端是单用户服务。公开演示站是独立静态文件，不连接你的个人后端。

## 真实数据接入

本项目**没有内置航司抓取器、Seats.aero API 集成或可免费使用的真实余票源**。你需要配置有权使用的 JSON 数据接口，或在浏览器手动导入快照。任何供应商的费用、授权或字段转换需要另行处理；默认不会购买任何 API。

在 `.env` 中设置：

```dotenv
AWARD_FEED_URL=https://your-authorized-provider.example/awards.json
AWARD_FEED_TOKEN=
POLL_SECONDS=900
BASIC_AUTH_USER=milewatch
BASIC_AUTH_PASSWORD=
```

`AWARD_FEED_TOKEN` 可选，以 Bearer 认证发送；地址由服务端配置，不能由公开页面修改。接口需直接返回如下数组（最多 20,000 条 / 5 MB，20 秒超时，不跟随重定向）。这是**格式示例，不是真实报价**：

```json
[
  {
    "id": "example-sfo-nrt-2027-02-10-business",
    "origin": "SFO",
    "destination": "NRT",
    "date": "2027-02-10",
    "airline": "Example Airline",
    "program": "Example Rewards",
    "cabin": "business",
    "miles": 60000,
    "taxes": 50,
    "currency": "USD",
    "seats": 2,
    "stops": 0,
    "observedAt": "2026-11-25T20:00:00Z"
  }
]
```

舱位：`economy` / `premium` / `business` / `first`。机场为三位大写代码，里程为正数，座位数与转机数为非负整数。`id` 应稳定且唯一。每次请求返回完整快照；旧库存会被替换。失败时保留旧数据并在关注页显示失败状态。不会把缓存称为订票确认。

设置数据源后重启服务。在 UI 中保存关注，到“我的关注”查看后台命中记录。每个关注/航班/日期/价格/座位组合只记录一次；保留最多 500 条事件与 10,000 条去重键。当前不支持邮件、短信、Webhook、浏览器推送、自动订票或多用户账号。移除关注不会清除历史事件。

公开网页导入只改变本浏览器数据；在自托管 UI 中导入航班也仅改变浏览器快照，不会替换后台数据源。将公开站的关注导出后，可在自托管“数据与部署”导入（替换现有列表）。

## 免费静态托管

`dist/` 是完整静态网站，不需要构建。可部署在 GitHub Pages 或其他静态托管上。公开版不会在关闭网页后执行后台检查。数据导入及筛选可工作；不含服务端轮询。

`.github/workflows/pages.yml` 提供 GitHub Pages 发布工作流。GitHub 仓库 Settings → Pages → Source 选择 GitHub Actions，再手动运行工作流。`test.yml` 对 push/PR 运行测试。无需 secrets。

## 测试

```sh
npm test
```

自动化覆盖组合筛选、输入校验、真实 HTTP 数据源轮询、关注保存、去重命中、重启恢复、跨来源写入拒绝与私密路径拒绝。浏览器手动验证搜索 → 设置阈值 → 保存关注 → 查看匹配。Docker 配置提供但未在本次环境运行容器。

## 安全与边界

- `.env`、数据目录、认证信息不提交 Git。服务的静态路径使用白名单。
- 输出转义，JSON 导入有大小与字段校验；CSV 对公式前缀转义。
- 后端支持 HTTP Basic 认证；只应通过 HTTPS 或本机访问。
- 无数据源时不会生成假后台提醒；公开站始终显著标记演示模式。
- 数据源更新失败不会清空缓存，详情展示采集时间；以里程计划官网的实际可兑换库存为准。
- 页面语言为中文；未实现城市级多机场代码、日历热力图、转点伙伴计算、预约预订。

## License

MIT
