using System;

namespace Msm.Unity.AI.Core
{
    [Serializable]
    public sealed class StateMachineDefinition
    {
        public string MachineId;
        public string StartState;
        public StateDefinition[] States;
        public TransitionDefinition[] Transitions;

        public StateDefinition FindState(string stateId)
        {
            if (States == null)
            {
                return null;
            }

            for (int i = 0; i < States.Length; i++)
            {
                if (States[i] != null && string.Equals(States[i].Id, stateId, StringComparison.Ordinal))
                {
                    return States[i];
                }
            }

            return null;
        }
    }

    [Serializable]
    public sealed class StateDefinition
    {
        public string Id;
        public string Name;
        public string Description;
        public string[] OnEnterActions;
        public string[] OnUpdateActions;
        public string[] OnExitActions;
    }

    [Serializable]
    public sealed class TransitionDefinition
    {
        public string Id;
        public string From;
        public string To;
        public string Description;
        public string ConditionMode;
        public ConditionReference[] Conditions;
        public int Priority;
    }

    [Serializable]
    public sealed class ConditionReference
    {
        public string ConditionId;
        public bool Expected;
    }
}
