# 栖居智能家居

在 12 × 8 米的户型上布置模型、控制设备和运行场景。三维空间和平面图读取 PostgreSQL 中的同一个家，设备通过独立的 HTTP 模拟器执行指令。初始住宅有 5 个房间、45 件物品。工作台中的“参观样板间”可以打开带独立卫浴的六空间住宅「桐影之家」。

## 启动

需要 Docker Desktop 或带 Compose v2 以上的 Docker Engine。管理员账号为 `admin`。本机测试可用 `start.cmd --demo` 或 `sh start.sh --demo` 启动，测试密码与账号相同。也可在项目根目录的本地 `.env` 中设置 `QIJU_PASSWORD`，以后双击 `start.cmd` 或运行 `sh start.sh` 即可登录。常规启动若未指定密码，首次运行会生成保存在项目专属卷内的密码。之后用同一命令可以继续使用原户型。

```sh
git clone --recurse-submodules -b feature/home3d-course https://github.com/valseeee/qiju-smart-home-3d.git
cd qiju-smart-home-3d
docker compose up --build -d --wait
docker compose exec -T app python -c "from backend.settings import secret; print(secret('QIJU_PASSWORD'))"
```

打开 [本地工作台](http://127.0.0.1:8765)。从 GitHub 下载分支 ZIP 时，构建脚本会按固定提交从上游取得 Home3D 的两个引擎模块并校验 SHA-256。递归克隆已包含这些模块。首次构建还需取得镜像和锁定的前端依赖。

| 操作 | 命令 |
| --- | --- |
| 查看运行状态 | `docker compose ps` |
| 暂停栖居 / 恢复 | `docker compose stop` / `docker compose start` |
| 运行后端回归 | `docker compose exec -T app python -m unittest discover -s tests -v` |
| 启动独立空白家 | `start.cmd --blank` 或 `sh start.sh --blank`，端口 8767 |
| 启用本地口语模型 | `start.cmd --ai` 或 `sh start.sh --ai`，首次会下载 Ollama 镜像和模型 |
| 停止空白家 | `docker compose -p qiju-blank stop` |

默认 Compose 项目名为 `qiju`。应用端口只绑定本机，数据库和设备模拟器只在项目内部网络提供服务。需要换端口时先设置环境变量 `QIJU_PORT`。数据卷 `qiju_household` 保存 PostgreSQL，`qiju_credentials` 保存本次部署使用的口令。

## 使用工作台

- **空间建模**　家具可从模型库拖入两种视图，也可先选择再点击落点。Home3D 参与端点吸附、移动和旋转。门窗、壁挂画、镜子和吊柜随墙段移动。选择房间可以单独查看该空间，在“编辑房间”里更换地材。日光与暮色用于比较照明，完整墙高可以查看顶装灯和吊扇。
- **样板参观**　「桐影之家」在 96 m² 内布置客厅、卧室、玄关、餐厨、书房与卫浴，共 100 件物品、17 台模拟设备。选择“室内看房”可从房间里的观察点拖动环视，也可用方向键转头、Home 键复位。画布旁可切换房间、观察点以及日光与暮色。确认套用后可控制设备、调整书柜摆件所在的层板，原布局可在“备份与恢复”中找回。
- **设备与场景**　选择灯、窗帘或空调查看能力和回执，在状态历史中切换开关、温度、模式等指标。灯光亮度、色温、窗帘开合和空调状态联动三维模型。“自动化场景”支持预览、条件、延时、动态温控、执行反馈和终止；一次场景结束后可以「撤销这次场景」，把仍保持场景写入值的设备恢复到执行前状态，被后续操作改过的设备会跳过并说明。通过环境页面调整实时样本与阈值。
- **清洁与管家**　为扫地机器人选择目标房间并预演路线，运行中可暂停、返航。智能管家支持中文设备指令、上下文追问、偏好和有日期依据的习惯建议。
- **口语指令**　常规指令由本地规则解析。启用可选的 `ai` 服务后，可以尝试“麻烦把客厅主灯点亮一下”。工作台显示模型理解的命令、设备与参数，确认后才会执行。模型离线时，普通指令和上下文控制仍可用。默认模型为 `qwen2.5:0.5b`，可通过 `QIJU_OLLAMA_MODEL` 指定。已有本机 Ollama 的 Docker Desktop 用户也可在环境变量中将 `QIJU_OLLAMA_URL` 设置为 `http://host.docker.internal:11434`。
- **数据**　物品清单支持筛选及 JSON 导入导出。导入时保留已有编号的物品和实时状态，缺少的物品按原编号补回。整屋备份支持差异预览、原子替换和回退。可在旧版界面导出整屋 JSON 后到新版恢复。整库迁移工具 `python -m backend.migrate_sqlite <旧库路径>` 还可转移历史记录，目标为新建的空 PostgreSQL 数据库，连接配置同应用。

## 技术与代码

| 部件 | 实际实现 |
| --- | --- |
| 前端 | React 19、Vite、React Three Fiber、Three.js。交互页面位于 `frontend/src/`。生产静态资源由 FastAPI 同源提供。 |
| 建模 | 课程路线 C。上游 Home3D 的约束与碰撞引擎直接参与布放、吸附和旋转。`layout.js` 处理 1 米 = 100 设计单位的映射。`House3D.jsx` 与 `Plan.jsx` 分别投影同一份布局。 |
| 模型 | `config/types.json` 定义 102 种模板。87 个 Kenney 模型与 7 个原创模型以 GLB 随项目提供，原创模型包括贵妃沙发、四种绿植、三联浮雕和拱镜。另有 8 种设备和门窗由 Three.js 构建。每种模板都有本地预览图。 |
| 服务与数据 | FastAPI、psycopg、PostgreSQL 16，结构见 `sql/schema.sql`。房间、设备和操作存入 JSONB，命令去重与状态历史在同一事务内提交。 |
| 实时通信 | 同源会话鉴权的 `/ws/state` 推送已提交快照，重连时发送完整状态。 |
| 设备接入 | 独立 FastAPI 模拟器通过 HTTP `/commands`、`/moves` 接收命令和位姿更新，业务控制入口为 `backend/control.py`。 |
| 部署 | Compose 编排 app、simulator、db 和首次生成口令的 init 服务。 |

前端开发可在 `frontend/` 执行 `npm ci` 和 `npm run dev`，开发服务器代理到已启动的本机后端。外部资源、固定提交与授权说明见 [第三方致谢](third_party/NOTICE.txt)。家具转换脚本在 `tools/import_furniture.py`。

项目协作遵循 [课程 Git 规范](AGENTS.md)。评审通过后从功能分支合并至 `main`。
