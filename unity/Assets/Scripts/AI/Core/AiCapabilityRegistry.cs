using System.Collections.Generic;
using UnityEngine;

namespace Msm.Unity.AI.Core
{
    public sealed class AiCapabilityRegistry
    {
        private readonly Dictionary<string, IAiAction> actions = new Dictionary<string, IAiAction>();
        private readonly Dictionary<string, IAiCondition> conditions = new Dictionary<string, IAiCondition>();

        public void Rebuild(GameObject owner)
        {
            actions.Clear();
            conditions.Clear();

            if (owner == null)
            {
                return;
            }

            MonoBehaviour[] components = owner.GetComponents<MonoBehaviour>();
            for (int i = 0; i < components.Length; i++)
            {
                MonoBehaviour component = components[i];
                if (component == null)
                {
                    continue;
                }

                RegisterAction(component as IAiAction, component);
                RegisterCondition(component as IAiCondition, component);
            }
        }

        public void EnterAction(string actionId, AiContext context)
        {
            IAiAction action;
            if (!TryGetAction(actionId, out action))
            {
                return;
            }

            action.OnEnter(context);
        }

        public AiActionStatus TickAction(string actionId, AiContext context, float deltaTime)
        {
            IAiAction action;
            if (!TryGetAction(actionId, out action))
            {
                return AiActionStatus.Failure;
            }

            return action.Tick(context, deltaTime);
        }

        public void ExitAction(string actionId, AiContext context)
        {
            IAiAction action;
            if (!TryGetAction(actionId, out action))
            {
                return;
            }

            action.OnExit(context);
        }

        public void ExecuteOneShotAction(string actionId, AiContext context)
        {
            IAiAction action;
            if (!TryGetAction(actionId, out action))
            {
                return;
            }

            action.OnEnter(context);
            action.Tick(context, 0f);
            action.OnExit(context);
        }

        public bool EvaluateCondition(string conditionId, AiContext context)
        {
            IAiCondition condition;
            if (!TryGetCondition(conditionId, out condition))
            {
                return false;
            }

            return condition.Evaluate(context);
        }

        private void RegisterAction(IAiAction action, MonoBehaviour source)
        {
            if (action == null || string.IsNullOrEmpty(action.Id))
            {
                return;
            }

            if (actions.ContainsKey(action.Id))
            {
                Debug.LogWarningFormat(source, "重复的 IAiAction Id：{0}。后注册的组件被忽略。", action.Id);
                return;
            }

            actions.Add(action.Id, action);
        }

        private void RegisterCondition(IAiCondition condition, MonoBehaviour source)
        {
            if (condition == null || string.IsNullOrEmpty(condition.Id))
            {
                return;
            }

            if (conditions.ContainsKey(condition.Id))
            {
                Debug.LogWarningFormat(source, "重复的 IAiCondition Id：{0}。后注册的组件被忽略。", condition.Id);
                return;
            }

            conditions.Add(condition.Id, condition);
        }

        private bool TryGetAction(string actionId, out IAiAction action)
        {
            if (actions.TryGetValue(actionId, out action))
            {
                return true;
            }

            Debug.LogWarningFormat("找不到 IAiAction：{0}", actionId);
            return false;
        }

        private bool TryGetCondition(string conditionId, out IAiCondition condition)
        {
            if (conditions.TryGetValue(conditionId, out condition))
            {
                return true;
            }

            Debug.LogWarningFormat("找不到 IAiCondition：{0}", conditionId);
            return false;
        }
    }
}
