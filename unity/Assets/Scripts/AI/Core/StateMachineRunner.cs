using System;
using UnityEngine;

namespace Msm.Unity.AI.Core
{
    public sealed class StateMachineRunner : MonoBehaviour
    {
        [SerializeField] private MonoBehaviour definitionProvider;
        [SerializeField] private bool startOnEnable = true;
        [SerializeField] private bool logTransitions = true;

        private readonly AiCapabilityRegistry registry = new AiCapabilityRegistry();
        private StateMachineDefinition definition;
        private StateDefinition currentState;
        private Blackboard blackboard;
        private AiContext context;
        private bool running;

        public string CurrentStateId
        {
            get { return currentState != null ? currentState.Id : string.Empty; }
        }

        public AiContext Context
        {
            get { return context; }
        }

        private void Awake()
        {
            blackboard = GetComponent<Blackboard>();
            if (blackboard == null)
            {
                blackboard = gameObject.AddComponent<Blackboard>();
            }

            context = new AiContext(gameObject, this, blackboard);
            registry.Rebuild(gameObject);
        }

        private void OnEnable()
        {
            if (startOnEnable)
            {
                StartMachine();
            }
        }

        private void Update()
        {
            if (!running || definition == null || currentState == null)
            {
                return;
            }

            Tick(Time.deltaTime);
        }

        public void StartMachine()
        {
            IStateMachineDefinitionProvider provider = ResolveDefinitionProvider();
            if (provider == null)
            {
                Debug.LogError("StateMachineRunner 找不到 IStateMachineDefinitionProvider。", this);
                return;
            }

            definition = provider.CreateDefinition();
            if (definition == null)
            {
                Debug.LogError("StateMachineDefinitionProvider 返回了 null。", this);
                return;
            }

            registry.Rebuild(gameObject);
            running = true;
            EnterState(definition.StartState);
        }

        public void StopMachine()
        {
            if (currentState != null)
            {
                ExitState(currentState);
            }

            running = false;
            currentState = null;
        }

        public void Tick(float deltaTime)
        {
            TransitionDefinition transition = FindBestTransition();
            if (transition != null)
            {
                ChangeState(transition.To, transition.Id);
                return;
            }

            TickUpdateActions(currentState, deltaTime);
        }

        private IStateMachineDefinitionProvider ResolveDefinitionProvider()
        {
            IStateMachineDefinitionProvider direct = definitionProvider as IStateMachineDefinitionProvider;
            if (direct != null)
            {
                return direct;
            }

            MonoBehaviour[] components = GetComponents<MonoBehaviour>();
            for (int i = 0; i < components.Length; i++)
            {
                IStateMachineDefinitionProvider provider = components[i] as IStateMachineDefinitionProvider;
                if (provider != null)
                {
                    return provider;
                }
            }

            return null;
        }

        private TransitionDefinition FindBestTransition()
        {
            if (definition.Transitions == null || currentState == null)
            {
                return null;
            }

            TransitionDefinition best = null;
            for (int i = 0; i < definition.Transitions.Length; i++)
            {
                TransitionDefinition transition = definition.Transitions[i];
                if (transition == null || !string.Equals(transition.From, currentState.Id, StringComparison.Ordinal))
                {
                    continue;
                }

                if (!PassesConditions(transition))
                {
                    continue;
                }

                if (best == null || transition.Priority > best.Priority)
                {
                    best = transition;
                }
            }

            return best;
        }

        private bool PassesConditions(TransitionDefinition transition)
        {
            ConditionReference[] conditions = transition.Conditions;
            if (conditions == null || conditions.Length == 0)
            {
                return true;
            }

            bool useAny = string.Equals(transition.ConditionMode, "any", StringComparison.OrdinalIgnoreCase);
            bool anyPassed = false;

            for (int i = 0; i < conditions.Length; i++)
            {
                ConditionReference condition = conditions[i];
                if (condition == null)
                {
                    continue;
                }

                bool actual = registry.EvaluateCondition(condition.ConditionId, context);
                bool passed = actual == condition.Expected;

                if (useAny && passed)
                {
                    return true;
                }

                if (!useAny && !passed)
                {
                    return false;
                }

                if (passed)
                {
                    anyPassed = true;
                }
            }

            return useAny ? anyPassed : true;
        }

        private void ChangeState(string nextStateId, string transitionId)
        {
            StateDefinition nextState = definition.FindState(nextStateId);
            if (nextState == null)
            {
                Debug.LogErrorFormat(this, "目标状态不存在：{0}", nextStateId);
                return;
            }

            string previousStateId = currentState != null ? currentState.Id : string.Empty;
            if (currentState != null)
            {
                ExitState(currentState);
            }

            currentState = nextState;
            EnterState(currentState.Id);

            if (logTransitions)
            {
                Debug.LogFormat(this, "状态切换：{0} -> {1} via {2}", previousStateId, nextStateId, transitionId);
            }
        }

        private void EnterState(string stateId)
        {
            StateDefinition state = definition.FindState(stateId);
            if (state == null)
            {
                Debug.LogErrorFormat(this, "起始状态不存在：{0}", stateId);
                running = false;
                return;
            }

            currentState = state;
            ExecuteOneShotActions(state.OnEnterActions);
            EnterUpdateActions(state);
        }

        private void ExitState(StateDefinition state)
        {
            ExitUpdateActions(state);
            ExecuteOneShotActions(state.OnExitActions);
        }

        private void EnterUpdateActions(StateDefinition state)
        {
            string[] actionIds = state.OnUpdateActions ?? new string[0];
            for (int i = 0; i < actionIds.Length; i++)
            {
                registry.EnterAction(actionIds[i], context);
            }
        }

        private void TickUpdateActions(StateDefinition state, float deltaTime)
        {
            string[] actionIds = state.OnUpdateActions ?? new string[0];
            for (int i = 0; i < actionIds.Length; i++)
            {
                AiActionStatus status = registry.TickAction(actionIds[i], context, deltaTime);
                if (status == AiActionStatus.Failure)
                {
                    Debug.LogWarningFormat(this, "Action 执行失败：{0}，当前状态：{1}", actionIds[i], state.Id);
                }
            }
        }

        private void ExitUpdateActions(StateDefinition state)
        {
            string[] actionIds = state.OnUpdateActions ?? new string[0];
            for (int i = 0; i < actionIds.Length; i++)
            {
                registry.ExitAction(actionIds[i], context);
            }
        }

        private void ExecuteOneShotActions(string[] actionIds)
        {
            actionIds = actionIds ?? new string[0];
            for (int i = 0; i < actionIds.Length; i++)
            {
                registry.ExecuteOneShotAction(actionIds[i], context);
            }
        }
    }
}
