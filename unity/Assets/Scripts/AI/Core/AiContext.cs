using UnityEngine;

namespace Msm.Unity.AI.Core
{
    public sealed class AiContext
    {
        public AiContext(GameObject owner, StateMachineRunner runner, Blackboard blackboard)
        {
            Owner = owner;
            Runner = runner;
            Blackboard = blackboard;
        }

        public GameObject Owner { get; private set; }

        public StateMachineRunner Runner { get; private set; }

        public Blackboard Blackboard { get; private set; }

        public Transform Transform
        {
            get { return Owner != null ? Owner.transform : null; }
        }

        public T GetOwnerComponent<T>() where T : Component
        {
            return Owner != null ? Owner.GetComponent<T>() : null;
        }
    }
}
