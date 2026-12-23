#pragma once

#include "CoreMinimal.h"
#include "ToolsetRegistry/ToolsetDefinition.h"
#include "LiveLayoutToolset.generated.h"

/** 关卡白盒工具。仅操作当前授权世界的 LiveLayout 白盒。返回 JSON，成功时 ok 为 true。 */
UCLASS()
class ULiveLayoutToolset : public UToolsetDefinition
{
    GENERATED_BODY()

public:
    /** 分页读取已加载白盒、选择状态及 contextId。Offset 从零起，每页最多 64 件。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="读取白盒上下文"))
    static FString GetContext(int32 Offset = 0);

    /** 用同一页的 contextId 和白盒 id 试算局部高度（厘米）。返回 previewId，不改关卡。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="预览白盒高度"))
    static FString PreviewHeight(const FString& ContextId, const FString& Id, double HeightCm);

    /** 试算轴对齐方体。BaseCenterCm 是世界底面中心，SizeCm 是长宽高。返回 previewId，不改关卡。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="预览新建白盒"))
    static FString PreviewBox(const FString& ContextId, FVector BaseCenterCm, FVector SizeCm);

    /** 仅在获得修改授权后提交一次预览。重新核对地图、对象和手改，成功可在 UE 中撤销，不保存关卡。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Write", DisplayName="提交白盒预览"))
    static FString CommitPreview(const FString& PreviewId);

    /** 用 requestJson 中的 contextId、operationId 和 edits 试算桥、平台、轮廓、切面、地形等，工作区可见，不落件。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="分步预览"))
    static FString PreviewEdit(const FString& RequestJson);

    /** 提交已在本机核准的 previewId、operationId，不会保存地图。后续分步用 ControlTask 的 next。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Write", DisplayName="提交本次任务"))
    static FString CommitEdit(const FString& RequestJson);

    /** 传入 taskId 和 since 序号，查询已落地结果及待解决冲突，不推进任务。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="读取任务"))
    static FString GetTask(const FString& RequestJson);

    /** 传入 taskId 与 action，支持 pause、resume、stop 或 next，next 必须带上一次返回的 current 数值作为 expectedCurrent。重试不会多建一笔。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="控制任务"))
    static FString ControlTask(const FString& RequestJson);

    /** 传入 taskId，预览逆操作，保留手工修改。回退也需要现场确认和 CommitEdit。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="预览任务回退"))
    static FString RevertTask(const FString& RequestJson);

    /** 查询选择、生效和待切换的角色能力与版本。requestJson 接受空对象。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="读取角色能力"))
    static FString GetTraversalProfile(const FString& RequestJson);

    /** 传入 contextId、from 和 to 脚底坐标及 action，支持 walk、jump、climb 或 mantle，结果不代表实跑。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="预检指定路线"))
    static FString CheckTraversal(const FString& RequestJson);

    /** 用 contextId 与可选的 start 起点请求本机确认试跑。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="请求试跑"))
    static FString BeginPlaytest(const FString& RequestJson);

    /** 用 contextId 请求结束本插件的试跑，保留待复核修改。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="请求结束"))
    static FString EndPlaytest(const FString& RequestJson);

    /** 传入 contextId，读取角色实际行进、起跳和落地报告，排除自由镜头。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="读取真实试跑"))
    static FString GetPlaytestFeedback(const FString& RequestJson);

    /** 传入 contextId，读取现场与编辑版的差异，不代替用户确认。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Read", DisplayName="读取待采纳差异"))
    static FString ReviewPlayEdits(const FString& RequestJson);
    /** 仅在深化页面内试算当前用户选择。requestJson 提供 contextId、ids 和可选的 directory。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Execute", DisplayName="预览原生化清单"))
    static FString PreviewFinish(const FString& RequestJson);

    /** 仅发布本机已经核准的清单。传入 contextId、previewId；不会自动保存地图。 */
    UFUNCTION(BlueprintCallable, Category="LiveLayout", meta=(AICallable, AIAccessMode="Write", DisplayName="交给 UE 深化"))
    static FString PublishNative(const FString& RequestJson);
};
