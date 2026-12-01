# 栖居智能家居

在同一套 12 × 8 米户型上布置模型、控制设备和运行场景。三维空间和平面图读取 PostgreSQL 中的同一个家。样板家有客厅、卧室、餐厨、玄关和书房，设备通过独立的 HTTP 模拟器执行指令。

## 启动

需要 Docker Desktop 或带 Compose v2 以上的 Docker Engine。Windows 双击 `start.cmd`，macOS / Linux 在项目根目录运行 `sh start.sh`。首次运行会构建镜像并生成保存在项目专属卷内的随机管理员口令。之后用同一命令可以继续使用原户型。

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

- **空间建模**　从模型库把家具拖到三维地面或平面图，也可以先选择模型再点击落点。点选模型后可以旋转、移动、编辑或移除。绘墙时依次点两个端点，Home3D 执行端点吸附。门窗贴墙布置，点击平面图上的墙段可调整端点，附着的门窗随墙移动。用空间导航聚焦房间，右侧按钮切换轴测、俯视、完整墙高与设备状态图层。三维视图也可将门窗直接拖到墙面。通过“物品与设备 → 添加”可以直接输入精确坐标。
- **设备与场景**　选择灯、窗帘或空调查看能力和回执，在状态历史中切换开关、温度、模式等指标。灯光亮度、色温、窗帘开合和空调状态联动三维模型。“自动化场景”支持预览、条件、延时、动态温控、执行反馈和终止。通过环境页面调整实时样本与阈值。
- **清洁与管家**　为扫地机器人选择目标房间并预演路线，运行中可暂停、返航。智能管家支持中文设备指令、上下文追问、偏好和有日期依据的习惯建议。
- **口语指令**　常规指令由本地规则解析。启用可选的 `ai` 服务后，可以尝试“麻烦把客厅主灯点亮一下”。工作台显示模型理解的命令、设备与参数，确认后才会执行。模型离线时，普通指令和上下文控制仍可用。默认模型为 `qwen2.5:0.5b`，可通过 `QIJU_OLLAMA_MODEL` 指定。已有本机 Ollama 的 Docker Desktop 用户也可在环境变量中将 `QIJU_OLLAMA_URL` 设置为 `http://host.docker.internal:11434`。
- **数据**　物品清单支持筛选及 JSON 导入导出。导入时保留已有编号的物品和实时状态，缺少的物品按原编号补回。整屋备份支持差异预览、原子替换和回退。可在旧版界面导出整屋 JSON 后到新版恢复。整库迁移工具 `python -m backend.migrate_sqlite <旧库路径>` 还可转移历史记录，目标为新建的空 PostgreSQL 数据库，连接配置同应用。

## 技术与代码

| 部件 | 实际实现 |
| --- | --- |
| 前端 | React 19、Vite、React Three Fiber、Three.js。交互页面位于 `frontend/src/`。生产静态资源由 FastAPI 同源提供。 |
| 建模 | 课程路线 C。上游 Home3D 的约束与碰撞引擎直接参与布放、吸附和旋转。`layout.js` 处理 1 米 = 100 设计单位的映射。`House3D.jsx` 与 `Plan.jsx` 分别投影同一份布局。 |
| 模型 | Kenney Furniture Kit 的本地 GLB 和预览图，加上程序化设备模型。规格由 `config/types.json` 管理，新类型可附模型资源或使用通用三维外形。 |
| 服务与数据 | FastAPI、psycopg、PostgreSQL 16，结构见 `sql/schema.sql`。房间、设备和操作存入 JSONB，命令去重与状态历史在同一事务内提交。 |
| 实时通信 | 同源会话鉴权的 `/ws/state` 推送已提交快照，重连时发送完整状态。 |
| 设备接入 | 独立 FastAPI 模拟器通过 HTTP `/commands`、`/moves` 接收命令和位姿更新，业务控制入口为 `backend/control.py`。 |
| 部署 | Compose 编排 app、simulator、db 和首次生成口令的 init 服务。 |

前端开发可在 `frontend/` 执行 `npm ci` 和 `npm run dev`，开发服务器代理到已启动的本机后端。外部资源、固定提交与授权说明见 [第三方致谢](third_party/NOTICE.txt)。家具转换脚本在 `tools/import_furniture.py`。

项目协作遵循 [课程 Git 规范](AGENTS.md)。评审通过后从功能分支合并至 `main`。
