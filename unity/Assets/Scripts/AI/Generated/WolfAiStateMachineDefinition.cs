using Msm.Unity.AI.Core;
using UnityEngine;

namespace Game.AI.Generated
{
    public sealed class WolfAiStateMachineDefinition : MonoBehaviour, IStateMachineDefinitionProvider
    {
        public StateMachineDefinition CreateDefinition()
        {
            return new StateMachineDefinition
            {
                MachineId = "wolf_ai",
                StartState = "patrol",
                States = new[]
                {
                    new StateDefinition
                    {
                        Id = "patrol",
                        Name = "巡逻",
                        Description = "在出生点附近随机巡逻，同时持续寻找敌人。",
                        OnEnterActions = new[] { "select_patrol_point" },
                        OnUpdateActions = new[] { "patrol_move" },
                        OnExitActions = new string[0]
                    },
                    new StateDefinition
                    {
                        Id = "chase",
                        Name = "追击",
                        Description = "发现敌人后锁定目标并持续追击。",
                        OnEnterActions = new[] { "lock_target" },
                        OnUpdateActions = new[] { "chase_target" },
                        OnExitActions = new string[0]
                    },
                    new StateDefinition
                    {
                        Id = "attack",
                        Name = "攻击",
                        Description = "目标在攻击距离内时持续攻击。",
                        OnEnterActions = new string[0],
                        OnUpdateActions = new[] { "attack_target" },
                        OnExitActions = new string[0]
                    },
                    new StateDefinition
                    {
                        Id = "flee",
                        Name = "逃跑",
                        Description = "低血量时远离敌人，直到到达安全距离。",
                        OnEnterActions = new string[0],
                        OnUpdateActions = new[] { "flee_to_safe_position" },
                        OnExitActions = new string[0]
                    }
                },
                Transitions = new[]
                {
                    Transition("patrol_to_flee", "patrol", "flee", "all", 100, Condition("low_health", true)),
                    Transition("patrol_to_chase", "patrol", "chase", "all", 50, Condition("enemy_visible", true), Condition("low_health", false)),
                    Transition("chase_to_flee", "chase", "flee", "all", 100, Condition("low_health", true)),
                    Transition("chase_to_attack", "chase", "attack", "all", 70, Condition("target_in_attack_range", true)),
                    Transition("chase_to_patrol", "chase", "patrol", "all", 40, Condition("target_lost", true)),
                    Transition("attack_to_flee", "attack", "flee", "all", 100, Condition("low_health", true)),
                    Transition("attack_to_chase", "attack", "chase", "all", 60, Condition("target_in_attack_range", false), Condition("target_lost", false)),
                    Transition("attack_to_patrol", "attack", "patrol", "all", 40, Condition("target_lost", true)),
                    Transition("flee_to_patrol", "flee", "patrol", "all", 50, Condition("safe_distance_reached", true), Condition("low_health", false))
                }
            };
        }

        private static TransitionDefinition Transition(string id, string from, string to, string conditionMode, int priority, params ConditionReference[] conditions)
        {
            return new TransitionDefinition
            {
                Id = id,
                From = from,
                To = to,
                ConditionMode = conditionMode,
                Priority = priority,
                Conditions = conditions
            };
        }

        private static ConditionReference Condition(string conditionId, bool expected)
        {
            return new ConditionReference
            {
                ConditionId = conditionId,
                Expected = expected
            };
        }
    }
}
