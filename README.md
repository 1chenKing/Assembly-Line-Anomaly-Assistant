# 装配线异常处理助手

一个面向汽车零部件装配线场景的异常处理原型，目标是把 `故障输入 -> 知识检索 -> 历史分析 -> 风险判断 -> 处理建议 -> 报修工单` 这一整条流程打通，并按**一线车间工人**的使用习惯组织界面。

## 实现的流程

###### 前期数据库构建

* 1.本地虚拟产线数据（测试用）
* 2.调用qwen的embedding模型对数据进行向量化
* 3.将向量化数据存储到chromaDB数据库

###### 实际工作流程

* 1.用户输入非结构化文本数据及故障代码
* 2.根据故障代码查询embedding数据库的存储数据
* 3.用户输入与查询数据中有关的手册均返回给llm
* 4.调用qwen api并设置prompt
* 5.返回结果
* 6.pandas实现数据分析功能
* 7.fast api模拟接口，并用ngrok发布
* 8.可在dify工作流中调用HTTP接口
* 9.前端页面展示上述功能

## 页面（车间视角）

* `/` 报障台：说现象 → 生成处置单 → 自动登记工单，右侧看工单状态 + 最近报修
* `/work-orders` 工单跟踪：筛选、查看、推进状态（待处理 / 处理中 / 已修复 / 已关闭）
* `/catalog` 故障字典：按代码 / 系统 / 关键词浏览全部标准知识卡
* `/result` 处置单详情：工单号 + 状态 + 执行卡片 + 诊断依据，可标记处理状态
* `/dashboard` 历史趋势看板（停机与频发分析）

## 接口

* `POST /diagnose` 报障诊断（自动建工单，返回 `wo_id`）
* `GET /query` 按故障代码查询标准卡
* `GET /api/work-orders` 工单列表 + 汇总
* `GET /api/work-orders/{wo_id}` 工单详情
* `PATCH /api/work-orders/{wo_id}` 更新工单状态
* `GET /api/catalog` 故障字典（支持 `q` 关键词搜索）
* `GET /stats` 系统 + 工单汇总
* `GET /health` 健康检查
* `GET /analytics/trends` 趋势分析
* `GET /analytics/records` 历史明细
* `GET /diagnosis/latest` 最近一次诊断 / 按 `wo_id` 回查工单

## 当前阶段

学习阶段的可运行原型
目前使用的是本地知识库、CSV 历史数据、JSON 报修工单和 FastAPI 模拟接口。

## 技术栈

* FastAPI
* ChromaDB
* Pandas
* Requests
* HTML / CSS / JavaScript

## 运行方式

```powershell
pip install chromadb fastapi uvicorn pandas requests python-dotenv
python -m uvicorn main:app --reload
```

然后打开：

* `http://127.0.0.1:8000/`
* `http://127.0.0.1:8000/work-orders`
* `http://127.0.0.1:8000/catalog`
* `http://127.0.0.1:8000/dashboard`
