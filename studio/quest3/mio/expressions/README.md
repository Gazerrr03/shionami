# 一段可复演的表情

以 [remembered.json](remembered.json) 为例。每段用 id 和 version 标识，intent 和 source 留下表演目的和来历。speaker 取 mate 或 listener，分别用于回答和倾听。user 和 reply 是两边的语境线索，avoid 是反例，example 是合成演示的一问一答。草稿默认隔离。

strength 和 duration 分别限制力度及总秒数。beats 每拍先写在整段中的时刻（0 到 1），再写动作强度。开始和结束自动回到零。拍间平滑插值，打断时按 release 指定的秒数收住。occupied 从有效动作推导实际占用部位。自然眨眼、口型和剧情动作保留给原有系统。

用 checkSkill 校验后，以 performanceTake 限制强度和时长，逐帧 samplePerformance。改表演时保留旧版本，勿把私聊当示例。
