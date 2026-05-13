using UnityEngine;

namespace Enemy.Spider
{
    public partial class SpiderStateMachine
    {
        private const float MoveArriveTolerance = 0.08f;
        private const float MoveTimeoutExtraRatio = 1.15f;
        private const float MoveTimeoutMinimum = 0.5f;

        private Vector3 _moveChoiceTarget;
        private float _moveChoiceTimeoutSeconds;

        [Header("Move Choice")]
        [Range(0f, 1f)]
        [SerializeField, Tooltip("向玩家方向移动的概率（可在 Inspector 中调节）。")]
        private float _moveToPlayerChance = 0.5f;

        private void EnterMoveChoice()
        {
            _moveChoiceTarget = ResolveMoveChoiceTarget();
            _moveChoiceTimeoutSeconds = CalculateMoveChoiceTimeout(_moveChoiceTarget);
        }

        private void TickMoveChoice(float deltaTime)
        {
            MoveToTarget(_moveChoiceTarget, deltaTime);
        }

        private void ExitMoveChoice()
        {
        }

        private bool CanMoveChoiceToWaitTwoSeconds()
        {
            if (Attribute == null || Attribute.CurrentPlayer == null)
                return false;

            return HasReachedMoveChoiceTarget() || StateElapsedSeconds >= _moveChoiceTimeoutSeconds;
        }

        private Vector3 ResolveMoveChoiceTarget()
        {
            if (TryResolvePlayerDirectionTarget(out Vector3 target))
                return target;

            return ResolveRandomDirectionTarget();
        }

        private bool TryResolvePlayerDirectionTarget(out Vector3 target)
        {
            target = transform.position;

            if (Attribute == null || Attribute.CurrentPlayer == null)
                return false;

            bool usePlayerDirection = Random.value < Mathf.Clamp01(_moveToPlayerChance);
            if (!usePlayerDirection)
                return false;

            Vector3 toPlayer = Attribute.CurrentPlayer.transform.position - transform.position;
            Vector3 horizontal = new Vector3(toPlayer.x, toPlayer.y, 0f);

            if (horizontal.sqrMagnitude <= Mathf.Epsilon)
                return false;

            target = transform.position + horizontal.normalized * Attribute.MoveRange;
            return true;
        }

        private Vector3 ResolveRandomDirectionTarget()
        {
            if (Attribute == null)
                return transform.position;

            float angle = Random.value * Mathf.PI * 2f;
            Vector3 direction = new Vector3(Mathf.Cos(angle), Mathf.Sin(angle), 0f);
            return transform.position + direction * Attribute.MoveRange;
        }

        private void MoveToTarget(Vector3 targetPosition, float deltaTime)
        {
            if (Attribute == null || deltaTime <= 0f)
                return;

            float speed = Mathf.Max(0.01f, Attribute.MoveSpeed);
            transform.position = Vector3.MoveTowards(
                transform.position,
                targetPosition,
                speed * deltaTime
            );
        }

        private bool HasReachedMoveChoiceTarget()
        {
            return Vector3.Distance(transform.position, _moveChoiceTarget) <= MoveArriveTolerance;
        }

        private float CalculateMoveChoiceTimeout(Vector3 targetPosition)
        {
            if (Attribute == null)
                return 0f;

            float distance = Vector3.Distance(transform.position, targetPosition);
            float speed = Mathf.Max(0.01f, Attribute.MoveSpeed);
            float estimatedSeconds = distance / speed;
            return Mathf.Max(MoveTimeoutMinimum, estimatedSeconds * MoveTimeoutExtraRatio);
        }
    }
}
